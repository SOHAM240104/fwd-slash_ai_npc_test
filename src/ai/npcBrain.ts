export type SituationType = "FIRE" | "FLOOD" | "OPPORTUNITY";

export type AIBrainInput = {
  ai: { x: number; y: number; adaptation: number };
  target: { x: number; y: number };
  situationType: SituationType;
};

export type AIBrainDecision = {
  nextX: number;
  nextY: number;
  reason: string;
};

const sign = (value: number): number => (value === 0 ? 0 : value > 0 ? 1 : -1);

export function getAIDecision(input: AIBrainInput): AIBrainDecision {
  const dx = input.target.x - input.ai.x;
  const dy = input.target.y - input.ai.y;

  const prioritizeX =
    input.situationType === "OPPORTUNITY"
      ? Math.abs(dx) >= Math.abs(dy)
      : Math.abs(dx) <= Math.abs(dy);

  const step = input.ai.adaptation >= 1.2 ? 2 : 1;
  const nextX = input.ai.x + (prioritizeX ? sign(dx) * step : 0);
  const nextY = input.ai.y + (!prioritizeX ? sign(dy) * step : 0);

  return {
    nextX,
    nextY,
    reason: `AI adapting with speed x${input.ai.adaptation.toFixed(2)}`,
  };
}
