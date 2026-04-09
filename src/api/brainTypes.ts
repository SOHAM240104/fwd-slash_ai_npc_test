/** Payload your Fwdslash agent should receive (system prompt: reply with JSON only). */
export type PacmanBrainRequest = {
  kind: "pacman_ghost_move";
  mazeGeneration: number;
  grid: { cols: number; rows: number };
  /** true = wall */
  walls: boolean[][];
  ghost: { x: number; y: number };
  player: { x: number; y: number };
  dotsRemaining: number;
  dotSample: { x: number; y: number }[];
};

/**
 * Your agent must return ONLY valid JSON matching this shape (no markdown fences).
 * Example: {"direction":"right","reason":"nearest pellet is east"}
 */
export type PacmanBrainResponse = {
  direction: "left" | "right" | "up" | "down";
  reason?: string;
};
