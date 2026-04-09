import type { EmotionVector } from "./types";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

/** Keep emotion in [0,1] per dimension and renormalize softly so one spike doesn't erase nuance. */
export function clampEmotion(e: EmotionVector): EmotionVector {
  return {
    joy: clamp01(e.joy),
    sadness: clamp01(e.sadness),
    fear: clamp01(e.fear),
    anger: clamp01(e.anger),
    disgust: clamp01(e.disgust),
  };
}

export type WorldEventKind =
  | "praised"
  | "insulted"
  | "threatened"
  | "betrayed"
  | "helped"
  | "ignored"
  | "accused"
  | "vindicated";

/** Event → rough deltas. Tune per game; flows into speech + planning + votes. */
export function emotionDeltaFromEvent(kind: WorldEventKind): Partial<EmotionVector> {
  switch (kind) {
    case "praised":
      return { joy: 0.12, sadness: -0.04, anger: -0.03 };
    case "insulted":
      return { anger: 0.14, sadness: 0.06, disgust: 0.05 };
    case "threatened":
      return { fear: 0.18, anger: 0.08, joy: -0.06 };
    case "betrayed":
      return { sadness: 0.12, anger: 0.15, disgust: 0.1, joy: -0.1 };
    case "helped":
      return { joy: 0.1, fear: -0.05, sadness: -0.04 };
    case "ignored":
      return { sadness: 0.05, anger: 0.04 };
    case "accused":
      return { fear: 0.1, anger: 0.12, disgust: 0.04 };
    case "vindicated":
      return { joy: 0.1, fear: -0.08, anger: -0.06 };
    default:
      return {};
  }
}

export function applyEmotionDelta(base: EmotionVector, delta: Partial<EmotionVector>): EmotionVector {
  const next: EmotionVector = { ...base };
  (Object.keys(delta) as (keyof EmotionVector)[]).forEach((k) => {
    const d = delta[k];
    if (typeof d === "number") next[k] += d;
  });
  return clampEmotion(next);
}

/** Dominant affect label for prompting / UI. */
export function dominantEmotion(e: EmotionVector): keyof EmotionVector {
  const entries = Object.entries(e) as [keyof EmotionVector, number][];
  return entries.reduce((a, b) => (b[1] > a[1] ? b : a))[0];
}
