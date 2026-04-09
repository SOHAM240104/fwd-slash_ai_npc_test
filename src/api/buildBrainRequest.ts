import type { PacmanBrainRequest } from "./brainTypes";
import { GRID_COLS, GRID_ROWS } from "../store/useGameStore";

const dotKey = (x: number, y: number): string => `${x},${y}`;

/** Compact dot sample for the prompt (cap size). */
export function buildPacmanBrainRequest(input: {
  walls: boolean[][];
  dots: Set<string>;
  ghost: { x: number; y: number };
  player: { x: number; y: number };
  mazeGeneration: number;
}): PacmanBrainRequest {
  const dotSample: { x: number; y: number }[] = [];
  for (const k of input.dots) {
    const [x, y] = k.split(",").map(Number);
    dotSample.push({ x, y });
    if (dotSample.length >= 24) break;
  }

  return {
    kind: "pacman_ghost_move",
    mazeGeneration: input.mazeGeneration,
    grid: { cols: GRID_COLS, rows: GRID_ROWS },
    walls: input.walls,
    ghost: { ...input.ghost },
    player: { ...input.player },
    dotsRemaining: input.dots.size,
    dotSample,
  };
}

export { dotKey };
