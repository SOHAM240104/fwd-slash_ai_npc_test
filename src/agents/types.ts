/**
 * Five-pillar character model: personality (fixed seed), live emotion, belief graph,
 * tiered memory, and structured plans. Each layer feeds the others.
 */

export type AgentId = string;

/** Bedrock: natural-language seed for every LLM call. Never replaced, only referenced. */
export type Personality = {
  /** Immutable description, e.g. "Sakura is spontaneous and artistic." */
  text: string;
};

/**
 * Live 5D affect (Ekman-style). Values in [0, 1]. Not cosmetic: drives tone, risk, alliances.
 */
export type EmotionVector = {
  joy: number;
  sadness: number;
  fear: number;
  anger: number;
  disgust: number;
};

/** Trust toward another agent. [0, 1]. */
export type BeliefMap = Record<AgentId, number>;

/** One structured goal the agent is pursuing (machine-readable, not vibes). */
export type PlanStep =
  | { kind: "move"; locationId: string; reason: string }
  | { kind: "interact"; targetAgentId: AgentId; reason: string }
  | { kind: "speak"; audience: AgentId | "room"; intent: string; reason: string }
  | { kind: "vote"; targetAgentId: AgentId | null; reason: string }
  | { kind: "wait"; untilMs: number; reason: string };

export type Plan = {
  id: string;
  primaryGoal: string;
  steps: PlanStep[];
  createdAtMs: number;
};

/** Short-term: recent events (recency-weighted). */
export type ShortTermMemory = {
  entries: { atMs: number; text: string; salience: number }[];
  maxEntries: number;
};

/** Medium tier: high-importance episodes that survived consolidation. */
export type SalientMemory = {
  entries: { atMs: number; text: string; importance: number; linkedAgentIds: AgentId[] }[];
  maxEntries: number;
};

/** Long-term: semantic facts (MVP: tagged text; later: embeddings / RAG). */
export type LongTermMemory = {
  facts: { id: string; text: string; tags: string[]; createdAtMs: number }[];
};

export type MemorySystem = {
  short: ShortTermMemory;
  salient: SalientMemory;
  long: LongTermMemory;
};

export type AgentCharacter = {
  id: AgentId;
  name: string;
  /** Village role label (job / social position), not secret game role. */
  role: string;
  /**
   * True only for the villager whose voice is the Fwdslash product agent (same five pillars
   * in the dashboard system prompt). Others are simulated locally or by separate calls.
   */
  embodiesFwdslashAgent?: boolean;
  personality: Personality;
  emotion: EmotionVector;
  belief: BeliefMap;
  memory: MemorySystem;
  activePlan: Plan | null;
};
