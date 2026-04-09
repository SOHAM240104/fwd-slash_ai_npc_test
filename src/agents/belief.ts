import type { AgentId, BeliefMap } from "./types";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** After quiet periods, trust drifts toward neutral ambivalence. */
export function decayBeliefTowardsNeutral(belief: BeliefMap, others: AgentId[], neutral = 0.5, rate = 0.02): BeliefMap {
  const next: BeliefMap = { ...belief };
  for (const id of others) {
    const t = next[id] ?? neutral;
    next[id] = clamp01(t + (neutral - t) * rate);
  }
  return next;
}

export function adjustTrust(
  belief: BeliefMap,
  targetId: AgentId,
  delta: number,
): BeliefMap {
  const next: BeliefMap = { ...belief };
  const cur = next[targetId] ?? 0.5;
  next[targetId] = clamp01(cur + delta);
  return next;
}

/** Cross-influence: fear + disgust nudge suspicion (lower trust) for non-allies. */
export function suspicionFromEmotion(fear: number, disgust: number, anger: number): number {
  return fear * 0.35 + disgust * 0.35 + anger * 0.2;
}
