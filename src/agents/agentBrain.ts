import type { AgentCharacter, AgentId, Plan } from "./types";
import { adjustTrust, decayBeliefTowardsNeutral, suspicionFromEmotion } from "./belief";
import { applyEmotionDelta, emotionDeltaFromEvent, type WorldEventKind } from "./emotion";
import { rememberEvent } from "./memory";
import { buildVotePlan } from "./plan";

export type BrainEvent =
  | { kind: "social"; subjectId: AgentId; worldEvent: WorldEventKind; note: string }
  | { kind: "tick"; nowMs: number; others: AgentId[] };

/**
 * Cross-influence wiring:
 * - Events → emotion + memory + belief (via memory text salience)
 * - Emotion → suspicion scores → plan refresh
 * - Quiet time → belief decay (relationships going cold)
 */
export function applyBrainEvent(agent: AgentCharacter, ev: BrainEvent): AgentCharacter {
  if (ev.kind === "tick") {
    const belief = decayBeliefTowardsNeutral(agent.belief, ev.others);
    return { ...agent, belief };
  }

  const nowMs = Date.now();
  const delta = emotionDeltaFromEvent(ev.worldEvent);
  const emotion = applyEmotionDelta(agent.emotion, delta);

  const salience =
    0.35 +
    Math.abs(delta.anger ?? 0) * 0.4 +
    Math.abs(delta.fear ?? 0) * 0.3 +
    Math.abs(delta.joy ?? 0) * 0.15;

  const memory = rememberEvent(agent.memory, nowMs, ev.note, salience);

  let belief = agent.belief;
  const sus = suspicionFromEmotion(emotion.fear, emotion.disgust, emotion.anger);
  if (ev.worldEvent === "betrayed" || ev.worldEvent === "accused") {
    belief = adjustTrust(belief, ev.subjectId, -0.12 - sus * 0.1);
  }
  if (ev.worldEvent === "helped" || ev.worldEvent === "praised") {
    belief = adjustTrust(belief, ev.subjectId, 0.08 + (emotion.joy * 0.05));
  }

  const activePlan = maybeRebuildPlan({ ...agent, emotion, belief, memory }, nowMs);

  return {
    ...agent,
    emotion,
    memory,
    belief,
    activePlan,
  };
}

/** Suspicion scores derived from belief inversion + emotional pressure. */
export function suspicionScores(agent: AgentCharacter, others: AgentId[]): Record<AgentId, number> {
  const s: Record<string, number> = {};
  const p = suspicionFromEmotion(agent.emotion.fear, agent.emotion.disgust, agent.emotion.anger);
  for (const id of others) {
    const trust = agent.belief[id] ?? 0.5;
    s[id] = clamp01(1 - trust + p * 0.25);
  }
  return s;
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

function maybeRebuildPlan(agent: AgentCharacter, nowMs: number): Plan | null {
  const others = Object.keys(agent.belief);
  if (others.length === 0) return agent.activePlan;
  const sus = suspicionScores(agent, others);
  return buildVotePlan({ nowMs, selfId: agent.id, suspicion: sus });
}

/** Payload for LLM: personality is always first; emotion/belief/memory shape output. */
export function buildLLMContext(agent: AgentCharacter, others: AgentId[]): string {
  const stm = agent.memory.short.entries.slice(-6).map((e) => e.text);
  const sal = agent.memory.salient.entries.slice(-4).map((e) => e.text);
  const ltm = agent.memory.long.facts.slice(-4).map((f) => f.text);
  const beliefLines = others.map((id) => `${id}: ${(agent.belief[id] ?? 0.5).toFixed(2)}`);

  return [
    `Personality (fixed seed): ${agent.personality.text}`,
    `Emotion: ${JSON.stringify(agent.emotion)}`,
    `Belief (trust): ${beliefLines.join("; ")}`,
    `Memory STM: ${stm.join(" | ")}`,
    `Memory salient: ${sal.join(" | ")}`,
    `Memory LTM: ${ltm.join(" | ")}`,
    agent.activePlan
      ? `Active plan: ${agent.activePlan.primaryGoal} → ${agent.activePlan.steps.map((s) => s.kind).join(", ")}`
      : "Active plan: none",
  ].join("\n");
}
