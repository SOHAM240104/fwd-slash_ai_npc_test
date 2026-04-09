import { GameCanvas } from "./components/GameCanvas";
import { MAZE_REGEN_MS, useGameStore } from "./store/useGameStore";
import { useEffect, useState } from "react";
import { callFwdslashBrain } from "./api/callFwdslashBrain";
import { buildPacmanBrainRequest } from "./api/buildBrainRequest";

const PacmanApp = () => {
  const player = useGameStore((state) => state.player);
  const ai = useGameStore((state) => state.ai);
  const mazeGeneration = useGameStore((state) => state.mazeGeneration);
  const nextMazeAtMs = useGameStore((state) => state.nextMazeAtMs);
  const lastMessage = useGameStore((state) => state.lastMessage);
  const dots = useGameStore((state) => state.dots);
  const brainMode = useGameStore((state) => state.brainMode);
  const brainStatus = useGameStore((state) => state.brainStatus);
  const setBrainMode = useGameStore((state) => state.setBrainMode);
  const setBrainStatus = useGameStore((state) => state.setBrainStatus);
  const setLastMessage = useGameStore((state) => state.setLastMessage);

  const [countdownSec, setCountdownSec] = useState(0);
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    const tick = () => {
      const now = performance.now();
      const left = Math.max(0, (nextMazeAtMs - now) / 1000);
      setCountdownSec(left);
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [nextMazeAtMs, mazeGeneration]);

  const brainUrl = import.meta.env.VITE_FWDSLASH_BRAIN_URL ?? "";

  const runBrainTest = async () => {
    setTesting(true);
    const state = useGameStore.getState();
    const req = buildPacmanBrainRequest({
      walls: state.walls,
      dots: state.dots,
      ghost: state.ai,
      player: state.player,
      mazeGeneration: state.mazeGeneration,
    });
    const res = await callFwdslashBrain(req);
    setTesting(false);
    if (res.ok) {
      setBrainStatus({
        lastOk: true,
        lastError: null,
        lastLatencyMs: res.latencyMs,
        lastReason: res.reason ?? null,
      });
      setLastMessage(`Test OK: ${res.reason ?? "direction"} (${res.latencyMs}ms)`);
    } else {
      setBrainStatus({
        lastOk: false,
        lastError: res.error,
        lastLatencyMs: res.latencyMs,
        lastReason: null,
      });
      setLastMessage(`Test failed: ${res.error}`);
    }
  };

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-slate-950 text-slate-100">
      <GameCanvas />
      <div className="pointer-events-auto absolute left-4 top-4 w-[440px] space-y-2 text-xs">
        <div className="rounded bg-black/50 px-3 py-2">Pacman — maze resets every {MAZE_REGEN_MS / 1000}s</div>
        <div className="rounded bg-black/50 px-3 py-2">Maze #{mazeGeneration}</div>
        <div className="flex flex-wrap items-center gap-2 rounded bg-black/50 px-3 py-2">
          <span className="font-medium text-slate-300">Ghost brain:</span>
          <button
            type="button"
            className={`rounded px-2 py-1 ${brainMode === "local" ? "bg-emerald-700" : "bg-slate-700"}`}
            onClick={() => setBrainMode("local")}
          >
            Local BFS
          </button>
          <button
            type="button"
            className={`rounded px-2 py-1 ${brainMode === "fwdslash" ? "bg-sky-700" : "bg-slate-700"}`}
            onClick={() => setBrainMode("fwdslash")}
          >
            Fwdslash AI
          </button>
          <button
            type="button"
            disabled={testing}
            className="rounded bg-violet-700 px-2 py-1 disabled:opacity-50"
            onClick={() => void runBrainTest()}
          >
            {testing ? "Testing…" : "Test brain now"}
          </button>
        </div>
        <div className="rounded bg-black/50 px-3 py-2 text-[11px] text-slate-400">
          Set <code className="text-slate-300">VITE_FWDSLASH_BRAIN_URL</code> in{" "}
          <code className="text-slate-300">.env.local</code>
        </div>
        <div className="rounded bg-black/50 px-3 py-2 text-[11px]">
          Endpoint: {brainUrl ? brainUrl : "(not set — using local BFS only)"}
        </div>
        <div className="rounded bg-black/50 px-3 py-2">
          Brain: {brainStatus.lastOk ? "OK" : "—"} {brainStatus.lastError ? `— ${brainStatus.lastError}` : ""}{" "}
          {brainStatus.lastLatencyMs ? `(${brainStatus.lastLatencyMs}ms)` : ""}
        </div>
        <div className="rounded bg-black/50 px-3 py-2">
          You: {player.score} dots | Ghost: {ai.score} dots | Dots left: {dots.size}
        </div>
        <div className="rounded bg-black/50 px-3 py-2">Next maze in: {countdownSec.toFixed(1)}s</div>
        <div className="rounded bg-black/50 px-3 py-2">{lastMessage}</div>
      </div>
      <div className="pointer-events-none absolute bottom-4 left-4 max-w-[480px] rounded bg-black/50 px-3 py-2 text-xs text-slate-200">
        Arrows: move • Fwdslash mode polls the agent ~2.2s; between polls ghost uses local BFS.
      </div>
    </main>
  );
};

export default PacmanApp;
