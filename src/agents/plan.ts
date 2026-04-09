import type { AgentId, Plan, PlanStep } from "./types";

let planCounter = 0;

export function createPlan(primaryGoal: string, steps: PlanStep[], nowMs: number): Plan {
  planCounter += 1;
  return {
    id: `plan-${planCounter}`,
    primaryGoal,
    steps,
    createdAtMs: nowMs,
  };
}

/** Example: social deduction vote plan driven by belief + emotion (caller supplies targets). */
export function buildVotePlan(args: {
  nowMs: number;
  selfId: AgentId;
  suspicion: Record<AgentId, number>;
  /** higher = more likely to vote */
}): Plan {
  const ranked = Object.entries(args.suspicion).sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const steps: PlanStep[] = [
    {
      kind: "speak",
      audience: "room",
      intent: "signal doubt without hard accusing",
      reason: "High cross-pressure from emotion + belief; test reactions.",
    },
  ];
  if (top) {
    steps.push({
      kind: "vote",
      targetAgentId: top[0],
      reason: `Highest suspicion score ${top[1].toFixed(2)} vs others.`,
    });
  } else {
    steps.push({ kind: "vote", targetAgentId: null, reason: "Insufficient signal — skip." });
  }
  return createPlan("Survive and align town with my reads", steps, args.nowMs);
}
