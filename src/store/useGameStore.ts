import { create } from "zustand";
import { findPathCells, generateRandomMaze } from "../maze/generateMaze";
import { nextStepTowardNearestDot } from "../maze/pathfinding";

export const GRID_COLS = 21;
export const GRID_ROWS = 15;
export const TILE_SIZE = 36;
export const SCREEN_WIDTH = GRID_COLS * TILE_SIZE;
export const SCREEN_HEIGHT = GRID_ROWS * TILE_SIZE;

export const MAZE_REGEN_MS = 20_000;

export type BrainMode = "local" | "fwdslash";

const dotKey = (x: number, y: number): string => `${x},${y}`;

type AgentState = {
  x: number;
  y: number;
  score: number;
};

type BrainStatus = {
  lastOk: boolean;
  lastError: string | null;
  lastLatencyMs: number;
  lastReason: string | null;
};

type GameState = {
  walls: boolean[][];
  dots: Set<string>;
  player: AgentState;
  ai: AgentState;
  mazeGeneration: number;
  mazeStartedAtMs: number;
  nextMazeAtMs: number;
  lastMessage: string;
  brainMode: BrainMode;
  brainStatus: BrainStatus;
  movePlayer: (dir: "left" | "right" | "up" | "down") => void;
  stepAILocal: () => void;
  tryApplyGhostDelta: (dx: number, dy: number) => boolean;
  tickMaze: (nowMs: number) => void;
  setBrainMode: (mode: BrainMode) => void;
  setBrainStatus: (patch: Partial<BrainStatus>) => void;
  setLastMessage: (msg: string) => void;
};

const ghostEatMove = (
  ai: AgentState,
  dots: Set<string>,
  nx: number,
  ny: number,
): { ai: AgentState; dots: Set<string> } => {
  const k = dotKey(nx, ny);
  let nextDots = dots;
  let aiScore = ai.score;
  if (nextDots.has(k)) {
    nextDots = new Set(nextDots);
    nextDots.delete(k);
    aiScore += 1;
  }
  return { ai: { ...ai, x: nx, y: ny, score: aiScore }, dots: nextDots };
};

const pickTwoSpawns = (paths: { x: number; y: number }[]): [{ x: number; y: number }, { x: number; y: number }] => {
  if (paths.length < 2) {
    return [
      { x: 1, y: 1 },
      { x: 3, y: 1 },
    ];
  }
  const a = paths[Math.floor(Math.random() * paths.length)]!;
  let b = paths[Math.floor(Math.random() * paths.length)]!;
  let guard = 0;
  while ((b.x === a.x && b.y === a.y) && guard < 50) {
    b = paths[Math.floor(Math.random() * paths.length)]!;
    guard += 1;
  }
  return [a, b];
};

const buildDots = (
  paths: { x: number; y: number }[],
  exclude: { x: number; y: number }[],
): Set<string> => {
  const ex = new Set(exclude.map((p) => dotKey(p.x, p.y)));
  const s = new Set<string>();
  for (const p of paths) {
    const k = dotKey(p.x, p.y);
    if (!ex.has(k)) s.add(k);
  }
  return s;
};

const buildInitialState = (nowMs: number): Omit<GameState, "movePlayer" | "stepAILocal" | "tryApplyGhostDelta" | "tickMaze" | "setBrainMode" | "setBrainStatus" | "setLastMessage"> => {
  const walls = generateRandomMaze(GRID_COLS, GRID_ROWS);
  const paths = findPathCells(walls);
  const [pSpawn, aiSpawn] = pickTwoSpawns(paths);
  const dots = buildDots(paths, [pSpawn, aiSpawn]);

  return {
    walls,
    dots,
    player: { x: pSpawn.x, y: pSpawn.y, score: 0 },
    ai: { x: aiSpawn.x, y: aiSpawn.y, score: 0 },
    mazeGeneration: 1,
    mazeStartedAtMs: nowMs,
    nextMazeAtMs: nowMs + MAZE_REGEN_MS,
    lastMessage: "New maze — eat dots before the ghost!",
    brainMode: "local",
    brainStatus: {
      lastOk: false,
      lastError: null,
      lastLatencyMs: 0,
      lastReason: null,
    },
  };
};

export const useGameStore = create<GameState>((set, get) => ({
  ...buildInitialState(performance.now()),

  setBrainMode: (mode) => set({ brainMode: mode }),
  setBrainStatus: (patch) =>
    set((s) => ({
      brainStatus: { ...s.brainStatus, ...patch },
    })),
  setLastMessage: (msg) => set({ lastMessage: msg }),

  movePlayer: (dir) =>
    set((state) => {
      const dx = dir === "left" ? -1 : dir === "right" ? 1 : 0;
      const dy = dir === "up" ? -1 : dir === "down" ? 1 : 0;
      const nx = state.player.x + dx;
      const ny = state.player.y + dy;
      if (ny < 0 || nx < 0 || ny >= GRID_ROWS || nx >= GRID_COLS) return state;
      if (state.walls[ny][nx]) return state;

      const k = dotKey(nx, ny);
      let nextDots = state.dots;
      let score = state.player.score;
      if (nextDots.has(k)) {
        nextDots = new Set(nextDots);
        nextDots.delete(k);
        score += 1;
      }

      return {
        player: { ...state.player, x: nx, y: ny, score },
        dots: nextDots,
      };
    }),

  tryApplyGhostDelta: (dx, dy) => {
    const state = get();
    const nx = state.ai.x + dx;
    const ny = state.ai.y + dy;
    if (nx < 0 || ny < 0 || nx >= GRID_COLS || ny >= GRID_ROWS) return false;
    if (state.walls[ny][nx]) return false;
    const moved = ghostEatMove(state.ai, state.dots, nx, ny);
    set({ ai: moved.ai, dots: moved.dots });
    return true;
  },

  stepAILocal: () =>
    set((state) => {
      const step = nextStepTowardNearestDot(state.walls, { x: state.ai.x, y: state.ai.y }, state.dots);
      if (!step) return state;
      const moved = ghostEatMove(state.ai, state.dots, step.x, step.y);
      return { ai: moved.ai, dots: moved.dots };
    }),

  tickMaze: (nowMs) =>
    set((state) => {
      if (nowMs < state.nextMazeAtMs) return state;

      const walls = generateRandomMaze(GRID_COLS, GRID_ROWS);
      const paths = findPathCells(walls);
      const [pSpawn, aiSpawn] = pickTwoSpawns(paths);
      const dots = buildDots(paths, [pSpawn, aiSpawn]);

      return {
        walls,
        dots,
        player: { x: pSpawn.x, y: pSpawn.y, score: 0 },
        ai: { x: aiSpawn.x, y: aiSpawn.y, score: 0 },
        mazeGeneration: state.mazeGeneration + 1,
        mazeStartedAtMs: nowMs,
        nextMazeAtMs: nowMs + MAZE_REGEN_MS,
        lastMessage: `Maze #${state.mazeGeneration + 1} — layout reshuffled!`,
      };
    }),
}));
