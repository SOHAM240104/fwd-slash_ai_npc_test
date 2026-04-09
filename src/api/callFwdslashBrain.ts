import type { PacmanBrainRequest, PacmanBrainResponse } from "./brainTypes";

const directionToDelta = (d: string): { dx: number; dy: number } | null => {
  switch (d) {
    case "left":
      return { dx: -1, dy: 0 };
    case "right":
      return { dx: 1, dy: 0 };
    case "up":
      return { dx: 0, dy: -1 };
    case "down":
      return { dx: 0, dy: 1 };
    default:
      return null;
  }
};

const tryParseJson = (text: string): unknown => {
  const trimmed = text.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  } catch {
    return null;
  }
};

const extractResponsePayload = (data: unknown): unknown => {
  if (!data || typeof data !== "object") return data;
  const o = data as Record<string, unknown>;
  if (typeof o.response === "string") {
    const inner = tryParseJson(o.response);
    return inner ?? o.response;
  }
  if (o.data && typeof o.data === "object") return o.data;
  if (o.message && typeof o.message === "string") {
    const inner = tryParseJson(o.message);
    return inner ?? o.message;
  }
  return data;
};

const normalizeBrainResponse = (raw: unknown): PacmanBrainResponse | null => {
  const payload = extractResponsePayload(raw);
  if (!payload || typeof payload !== "object") return null;
  const p = payload as Record<string, unknown>;
  const dir = p.direction;
  if (dir !== "left" && dir !== "right" && dir !== "up" && dir !== "down") return null;
  return {
    direction: dir,
    reason: typeof p.reason === "string" ? p.reason : undefined,
  };
};

export type BrainCallResult =
  | { ok: true; dx: number; dy: number; reason?: string; latencyMs: number; raw?: unknown }
  | { ok: false; error: string; latencyMs: number };

/**
 * POST JSON to Fwdslash (or your proxy). Set `VITE_FWDSLASH_BRAIN_URL` in `.env.local`.
 * Body shape matches what many chat/agent APIs accept; adjust proxy if your tenant differs.
 */
export async function callFwdslashBrain(state: PacmanBrainRequest): Promise<BrainCallResult> {
  const url = import.meta.env.VITE_FWDSLASH_BRAIN_URL as string | undefined;
  if (!url || url === "") {
    return { ok: false, error: "VITE_FWDSLASH_BRAIN_URL is not set", latencyMs: 0 };
  }

  const started = performance.now();
  const body = {
    message: JSON.stringify(state),
    metadata: { source: "fwdslash_ai_pacman", kind: state.kind },
  };

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const latencyMs = Math.round(performance.now() - started);
    const text = await res.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      parsed = { raw: text };
    }

    if (!res.ok) {
      return { ok: false, error: `HTTP ${res.status}: ${text.slice(0, 200)}`, latencyMs };
    }

    const normalized = normalizeBrainResponse(parsed);
    if (!normalized) {
      return { ok: false, error: "Could not parse { direction } from agent response", latencyMs };
    }

    const delta = directionToDelta(normalized.direction);
    if (!delta) {
      return { ok: false, error: "Invalid direction from agent", latencyMs };
    }

    return {
      ok: true,
      dx: delta.dx,
      dy: delta.dy,
      reason: normalized.reason,
      latencyMs,
      raw: parsed,
    };
  } catch (e) {
    const latencyMs = Math.round(performance.now() - started);
    const message = e instanceof Error ? e.message : String(e);
    return { ok: false, error: message, latencyMs };
  }
}
