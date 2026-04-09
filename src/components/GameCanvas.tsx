import { Application, extend, useTick } from "@pixi/react";
import { Container, Graphics } from "pixi.js";
import { useCallback, useEffect, useRef } from "react";
import { callFwdslashBrain } from "../api/callFwdslashBrain";
import { buildPacmanBrainRequest } from "../api/buildBrainRequest";
import {
  GRID_COLS,
  GRID_ROWS,
  SCREEN_HEIGHT,
  SCREEN_WIDTH,
  TILE_SIZE,
  useGameStore,
} from "../store/useGameStore";

extend({
  Container,
  Graphics,
});

const AI_STEP_MS = 180;
const BRAIN_POLL_MS = 2200;

const GameWorld = () => {
  const aiElapsedRef = useRef(0);
  const apiElapsedRef = useRef(0);
  const brainOverrideRef = useRef<{ dx: number; dy: number } | null>(null);
  const brainPendingRef = useRef(false);

  const walls = useGameStore((s) => s.walls);
  const dots = useGameStore((s) => s.dots);
  const player = useGameStore((s) => s.player);
  const ai = useGameStore((s) => s.ai);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.repeat) return;
      const state = useGameStore.getState();
      if (event.code === "ArrowLeft") state.movePlayer("left");
      if (event.code === "ArrowRight") state.movePlayer("right");
      if (event.code === "ArrowUp") state.movePlayer("up");
      if (event.code === "ArrowDown") state.movePlayer("down");
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useTick((ticker) => {
    const now = performance.now();
    const state = useGameStore.getState();
    state.tickMaze(now);

    apiElapsedRef.current += ticker.deltaMS;
    if (
      state.brainMode === "fwdslash" &&
      apiElapsedRef.current >= BRAIN_POLL_MS &&
      !brainPendingRef.current
    ) {
      apiElapsedRef.current = 0;
      const mazeGen = state.mazeGeneration;
      brainPendingRef.current = true;

      const req = buildPacmanBrainRequest({
        walls: state.walls,
        dots: state.dots,
        ghost: state.ai,
        player: state.player,
        mazeGeneration: state.mazeGeneration,
      });

      void callFwdslashBrain(req).then((res) => {
        brainPendingRef.current = false;
        const s = useGameStore.getState();
        if (mazeGen !== s.mazeGeneration) return;

        if (res.ok) {
          brainOverrideRef.current = { dx: res.dx, dy: res.dy };
          s.setBrainStatus({
            lastOk: true,
            lastError: null,
            lastLatencyMs: res.latencyMs,
            lastReason: res.reason ?? null,
          });
          s.setLastMessage(`Fwdslash brain: ${res.reason ?? "move"}`);
        } else {
          s.setBrainStatus({
            lastOk: false,
            lastError: res.error,
            lastLatencyMs: res.latencyMs,
            lastReason: null,
          });
        }
      });
    }

    aiElapsedRef.current += ticker.deltaMS;
    if (aiElapsedRef.current >= AI_STEP_MS) {
      aiElapsedRef.current = 0;
      const s = useGameStore.getState();

      if (s.brainMode === "fwdslash" && brainOverrideRef.current) {
        const { dx, dy } = brainOverrideRef.current;
        brainOverrideRef.current = null;
        const applied = s.tryApplyGhostDelta(dx, dy);
        if (!applied) {
          s.stepAILocal();
        }
      } else {
        s.stepAILocal();
      }
    }
  });

  const drawScene = useCallback(
    (g: Graphics) => {
      g.clear();

      g.rect(0, 0, SCREEN_WIDTH, SCREEN_HEIGHT);
      g.fill(0x020617);

      for (let y = 0; y < GRID_ROWS; y += 1) {
        for (let x = 0; x < GRID_COLS; x += 1) {
          const px = x * TILE_SIZE;
          const py = y * TILE_SIZE;
          if (walls[y]?.[x]) {
            g.rect(px + 1, py + 1, TILE_SIZE - 2, TILE_SIZE - 2);
            g.fill(0x1d4ed8);
            g.stroke({ width: 2, color: 0x1e3a8a });
          }
        }
      }

      dots.forEach((_, key) => {
        const [sx, sy] = key.split(",").map(Number);
        const cx = sx * TILE_SIZE + TILE_SIZE / 2;
        const cy = sy * TILE_SIZE + TILE_SIZE / 2;
        g.circle(cx, cy, 3);
        g.fill(0xfde68a);
      });

      const pcx = player.x * TILE_SIZE + TILE_SIZE / 2;
      const pcy = player.y * TILE_SIZE + TILE_SIZE / 2;
      g.circle(pcx, pcy, TILE_SIZE * 0.36);
      g.fill(0xfacc15);

      const acx = ai.x * TILE_SIZE + TILE_SIZE / 2;
      const acy = ai.y * TILE_SIZE + TILE_SIZE / 2;
      g.circle(acx, acy, TILE_SIZE * 0.36);
      g.fill(0xf43f5e);
      g.circle(acx - 6, acy - 6, 3);
      g.fill(0xffffff);
      g.circle(acx + 6, acy - 6, 3);
      g.fill(0xffffff);
    },
    [ai.x, ai.y, dots, player.x, player.y, walls],
  );

  return (
    <pixiContainer>
      <pixiGraphics draw={drawScene} />
    </pixiContainer>
  );
};

export const GameCanvas = () => {
  return (
    <div className="h-screen w-screen">
      <Application width={SCREEN_WIDTH} height={SCREEN_HEIGHT} background={0x020617}>
        <GameWorld />
      </Application>
    </div>
  );
};
