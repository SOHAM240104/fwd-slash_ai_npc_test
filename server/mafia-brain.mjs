/**
 * Town vs Impostor bot lines: Fwdslash / MAFIA_BRAIN_URL / OpenAI — models carry voice; fallback is "…" if offline.
 *
 * Fwdslash (same envelope as Pacman / brain-proxy):
 *   FWDSLASH_UPSTREAM_URL + FWDSLASH_API_KEY — direct to your Fwdslash HTTP agent
 *   MAFIA_FWDSLASH_URL — single override (e.g. http://localhost:8787/brain when running npm run brain-proxy)
 *   FWDSLASH_MAFIA_TOBY_URL / FWDSLASH_MAFIA_BLOSSOM_URL — per-bot endpoints if your tenant splits agents
 *
 * Body: { message: JSON.stringify({ kind: "mafia_discuss", ... }), metadata: { source: "fwdslash_ai_mafia", kind: "mafia_discuss", bot } }
 * Response: JSON with line | reply | text (or nested in message/response like Pacman).
 *
 * Other:
 *   MAFIA_BRAIN_URL — POST { system, user } → { line } | text
 *   MAFIA_OPENAI_API_KEY or OPENAI_API_KEY — OpenAI-compatible chat
 */

import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");
const MEMORY_PATH = path.join(DATA_DIR, "mafia-user-memory.json");

/** @type {Record<string, unknown> | null} */
let memoryCache = null;

export function normalizeProfileKey(name) {
  const s = String(name ?? "player")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 48);
  return s || "player";
}

/** @param {{ players: Map<string, { isAI: boolean, ws: unknown }> }} room */
export function setRoomHumanProfile(room) {
  const humans = [...room.players.values()].filter((p) => !p.isAI && p.ws);
  const h = humans[0];
  room.humanProfileKey = h ? normalizeProfileKey(h.name) : "player";
}

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

async function loadMemory() {
  if (memoryCache) return memoryCache;
  try {
    const raw = await fs.readFile(MEMORY_PATH, "utf8");
    memoryCache = JSON.parse(raw);
  } catch {
    memoryCache = {};
  }
  return memoryCache;
}

async function saveMemory() {
  await ensureDataDir();
  await fs.writeFile(MEMORY_PATH, JSON.stringify(memoryCache ?? {}, null, 2), "utf8");
}

/**
 * Learn from human chat: rolling transcript + simple stats (no fixed reply lines).
 * @param {string} profileKey
 * @param {string} text
 */
export async function recordHumanChat(profileKey, text) {
  const mem = await loadMemory();
  const key = profileKey || "player";
  const p = mem[key] ?? {
    recentHuman: [],
    messageCount: 0,
    avgMessageLength: 0,
    mentions: { toby: 0, blossom: 0 },
    lastUpdated: 0,
  };
  const t = text.trim();
  if (!t) return;

  p.recentHuman = [...(p.recentHuman ?? []), t].slice(-25);
  p.messageCount = (p.messageCount ?? 0) + 1;
  const n = p.messageCount;
  const len = t.length;
  p.avgMessageLength = ((p.avgMessageLength ?? 0) * (n - 1) + len) / n;
  const low = t.toLowerCase();
  if (/\btoby\b/i.test(t)) p.mentions.toby = (p.mentions.toby ?? 0) + 1;
  if (/\bblossom\b/i.test(t)) p.mentions.blossom = (p.mentions.blossom ?? 0) + 1;
  if (/impost|sus|sketch|lying|fake|fram|vote/i.test(low)) p.lastAccusatory = Date.now();
  p.lastUpdated = Date.now();
  mem[key] = p;
  memoryCache = mem;
  await saveMemory().catch(() => {});
}

function recentAiTexts(room, speakerName, n = 6) {
  return room.chat
    .filter((c) => c.from === speakerName)
    .slice(-n)
    .map((c) => stripOwnSpeakerPrefix(speakerName, c.text));
}

function sanitizeLine(s) {
  return String(s ?? "")
    .replace(/\s+/g, " ")
    .replace(/["'`]{2,}/g, "")
    .trim()
    .slice(0, 280);
}

/**
 * Chat rows use { from, text } and the UI renders `from: text`. Strip repeated `Name:`
 * prefixes from models/heuristics so we never show `Toby: Toby: …`.
 */
export function stripOwnSpeakerPrefix(speakerName, text) {
  let t = String(text ?? "").trim();
  if (!speakerName || !t) return t;
  const esc = String(speakerName).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`^${esc}:\\s*`, "i");
  for (let i = 0; i < 6; i++) {
    const n = t.replace(re, "").trim();
    if (n === t) break;
    t = n;
  }
  return t;
}

export function finalizeAiMessageBody(name, text) {
  return stripOwnSpeakerPrefix(name, sanitizeLine(text));
}

/** Blocks old template-soup / bad upstream echoes (undefined, ∅, name+name+name, etc.). */
function isLikelyGarbageOutput(line) {
  const t = String(line);
  if (!t.trim()) return true;
  if (/\bundefined\b/i.test(t)) return true;
  if (t.includes("∅")) return true;
  if (/[A-Za-z]+\+[A-Za-z]+\+[A-Za-z]+/.test(t)) return true;
  if (/\b(Toby|Blossom|Player)undefined/i.test(t)) return true;
  if (/\b(Blossom|Toby)\[-?\d+\]/i.test(t)) return true;
  if (/\b(IMPOSTOR|CREWMATE)\s*[·.]+\s*\d+/i.test(t)) return true;
  if (/human\s*[·/]\s*∅/i.test(t)) return true;
  return false;
}

async function openaiComplete(system, user) {
  const key = process.env.MAFIA_OPENAI_API_KEY || process.env.OPENAI_API_KEY;
  const base = (process.env.MAFIA_OPENAI_BASE_URL || "https://api.openai.com/v1").replace(/\/$/, "");
  const model = process.env.MAFIA_OPENAI_MODEL || "gpt-4o-mini";
  if (!key) return null;

  const ms = Number(process.env.MAFIA_LLM_TIMEOUT_MS ?? 18_000);
  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), ms);
  let r;
  try {
    r = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        max_tokens: 160,
        temperature: 0.92,
      }),
      signal: ac.signal,
    });
  } catch {
    clearTimeout(tid);
    return null;
  }
  clearTimeout(tid);
  if (!r.ok) {
    const err = await r.text();
    throw new Error(`OpenAI: ${r.status} ${err}`);
  }
  const j = await r.json();
  return sanitizeLine(j?.choices?.[0]?.message?.content ?? "");
}

async function customBrainComplete(system, user) {
  const url = process.env.MAFIA_BRAIN_URL;
  if (!url) return null;
  const ms = Number(process.env.MAFIA_LLM_TIMEOUT_MS ?? 18_000);
  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), ms);
  let r;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ system, user }),
      signal: ac.signal,
    });
  } catch {
    clearTimeout(tid);
    return null;
  }
  clearTimeout(tid);
  if (!r.ok) throw new Error(`MAFIA_BRAIN_URL: ${r.status}`);
  const ct = r.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const j = await r.json();
    return sanitizeLine(j.line ?? j.text ?? j.reply ?? "");
  }
  return sanitizeLine(await r.text());
}

const tryParseJson = (text) => {
  const trimmed = String(text).trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    return null;
  }
};

const extractResponsePayload = (data) => {
  if (!data || typeof data !== "object") return data;
  const o = /** @type {Record<string, unknown>} */ (data);
  if (typeof o.response === "string") {
    const inner = tryParseJson(o.response);
    return inner ?? o.response;
  }
  if (o.data && typeof o.data === "object") return o.data;
  if (typeof o.message === "string") {
    const inner = tryParseJson(o.message);
    return inner ?? o.message;
  }
  return data;
};

/** @param {unknown} raw */
function lineFromFwdslashPayload(raw) {
  const payload = extractResponsePayload(raw);
  if (typeof payload === "string") return sanitizeLine(payload);
  if (!payload || typeof payload !== "object") return null;
  const p = /** @type {Record<string, unknown>} */ (payload);
  if (p.direction != null && p.line == null && p.reply == null) return null;
  const choices = p.choices;
  if (Array.isArray(choices) && choices[0] && typeof choices[0] === "object") {
    const c0 = /** @type {Record<string, unknown>} */ (choices[0]);
    const msg = c0.message;
    if (msg && typeof msg === "object") {
      const content = /** @type {Record<string, unknown>} */ (msg).content;
      if (typeof content === "string") return sanitizeLine(content);
    }
  }
  const direct = p.line ?? p.reply ?? p.text ?? p.content;
  if (typeof direct === "string") return sanitizeLine(direct);
  return null;
}

function resolveFwdslashMafiaUrl(speakerName) {
  const n = String(speakerName).toLowerCase();
  if (n === "toby" && process.env.FWDSLASH_MAFIA_TOBY_URL) return process.env.FWDSLASH_MAFIA_TOBY_URL;
  if (n === "blossom" && process.env.FWDSLASH_MAFIA_BLOSSOM_URL) return process.env.FWDSLASH_MAFIA_BLOSSOM_URL;
  return process.env.MAFIA_FWDSLASH_URL || process.env.FWDSLASH_UPSTREAM_URL || null;
}

/**
 * Call Fwdslash bots with the same JSON shape as src/api/callFwdslashBrain.ts (message + metadata).
 */
async function fwdslashMafiaComplete({
  system,
  user,
  speaker,
  role,
  transcript,
  memoryHint,
}) {
  const url = resolveFwdslashMafiaUrl(speaker);
  if (!url) return null;

  const state = {
    kind: "mafia_discuss",
    speaker,
    role,
    system,
    user,
    transcript,
    memory: memoryHint,
  };
  const body = {
    message: JSON.stringify(state),
    metadata: {
      source: "fwdslash_ai_mafia",
      kind: "mafia_discuss",
      bot: String(speaker).toLowerCase(),
    },
  };

  const ms = Number(process.env.MAFIA_LLM_TIMEOUT_MS ?? 18_000);
  const ac = new AbortController();
  const tid = setTimeout(() => ac.abort(), ms);
  const apiKey = process.env.FWDSLASH_API_KEY ?? "";
  let r;
  try {
    r = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal: ac.signal,
    });
  } catch {
    clearTimeout(tid);
    return null;
  }
  clearTimeout(tid);

  const text = await r.text();
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = { raw: text };
  }
  if (!r.ok) return null;
  let line = lineFromFwdslashPayload(parsed);
  if (!line && text.trim()) {
    const trimmed = text.trim();
    if (!trimmed.startsWith("{")) line = sanitizeLine(trimmed);
  }
  return line;
}

function getDebateContext(room, aiName) {
  const other = aiName === "Toby" ? "Blossom" : "Toby";
  const lastFromOther = [...room.chat].reverse().find((c) => c.from === other);
  const raw = lastFromOther?.text?.trim() ?? "";
  return { other, lastFromOther: stripOwnSpeakerPrefix(other, raw) };
}

/**
 * @param {{ chat: { from: string, text: string, ts: number }[], humanProfileKey?: string, players: Map<string, unknown> }} room
 * @param {{ name: string, role?: string, isAI?: boolean }} ai
 */
export async function generateAiLine(room, ai) {
  const profileKey = room.humanProfileKey ?? "player";
  const mem = await loadMemory();
  const profile = mem[profileKey] ?? {};

  const debateContext = getDebateContext(room, ai.name);

  const transcript = room.chat
    .slice(-50)
    .map((c) => `${c.from}: ${stripOwnSpeakerPrefix(c.from, c.text)}`)
    .join("\n");

  const roleHint =
    ai.role === "IMPOSTOR"
      ? "You are the impostor. Stay in character; do not reveal it."
      : "You are a crewmate. Stay in character.";

  const memoryHint = JSON.stringify({
    sessionsSeen: profile.messageCount ?? 0,
  });

  // Short prompts — trained models (Fwdslash etc.) supply tone; we only anchor scene + role.
  const system = [
    `You are ${ai.name} in a 3-player Town vs Impostor chat (you, ${debateContext.other}, and a human).`,
    roleHint,
    "One line of dialogue only, max 200 characters. No name prefix (the UI shows your name).",
  ].join(" ");

  const user = [
    transcript || "(no messages yet)",
    debateContext.lastFromOther
      ? `\n${debateContext.other} (last): ${debateContext.lastFromOther.slice(0, 200)}`
      : "",
    `\n\nReply as ${ai.name} with your next line:`,
  ].join("");

  const recent = new Set(recentAiTexts(room, ai.name, 8));

  let line = "";
  try {
    if (process.env.MAFIA_BRAIN_URL) {
      line = await customBrainComplete(system, user);
    }
    if (!line) {
      line = await fwdslashMafiaComplete({
        system,
        user,
        speaker: ai.name,
        role: ai.role,
        transcript,
        memoryHint,
      });
    }
    if (!line) {
      line = await openaiComplete(system, user);
    }
  } catch {
    line = "";
  }

  if (!line) {
    line = "…";
  }

  line = finalizeAiMessageBody(ai.name, line);
  if (isLikelyGarbageOutput(line)) {
    line = finalizeAiMessageBody(ai.name, "…");
  }
  if (recent.has(line)) {
    line = finalizeAiMessageBody(ai.name, `${line} (${randomBytes(2).readUInt16BE(0) % 99})`);
  }

  return line || finalizeAiMessageBody(ai.name, "…");
}
