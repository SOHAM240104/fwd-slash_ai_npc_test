import type { AgentId, LongTermMemory, MemorySystem, SalientMemory, ShortTermMemory } from "./types";

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export function pushShortTerm(stm: ShortTermMemory, atMs: number, text: string, salience: number): ShortTermMemory {
  const entries = [...stm.entries, { atMs, text, salience: clamp01(salience) }];
  const trimmed = entries.slice(-stm.maxEntries);
  return { ...stm, entries: trimmed };
}

/** Promote very salient STM into salient tier (simple consolidation). */
export function consolidateToSalient(
  stm: ShortTermMemory,
  salient: SalientMemory,
  _nowMs: number,
  importanceThreshold = 0.65,
): { stm: ShortTermMemory; salient: SalientMemory } {
  const promoted: SalientMemory["entries"] = [];
  const remain: ShortTermMemory["entries"] = [];
  for (const e of stm.entries) {
    if (e.salience >= importanceThreshold) {
      promoted.push({
        atMs: e.atMs,
        text: e.text,
        importance: e.salience,
        linkedAgentIds: extractMentionedIds(e.text),
      });
    } else {
      remain.push(e);
    }
  }
  const merged = [...salient.entries, ...promoted].sort((a, b) => b.importance - a.importance).slice(0, salient.maxEntries);
  return { stm: { ...stm, entries: remain }, salient: { ...salient, entries: merged } };
}

function extractMentionedIds(text: string): AgentId[] {
  const ids = ["charles", "adam", "toby", "blossom", "sakura", "gwen"];
  return ids.filter((id) => text.toLowerCase().includes(id));
}

export function addLongTermFact(ltm: LongTermMemory, text: string, tags: string[], nowMs: number): LongTermMemory {
  const id = `f-${nowMs}-${Math.random().toString(36).slice(2, 8)}`;
  return { facts: [...ltm.facts, { id, text, tags, createdAtMs: nowMs }] };
}

/** MVP semantic retrieval: substring + tag overlap. Replace with embeddings later. */
export function retrieveLongTerm(ltm: LongTermMemory, query: string, limit = 5): LongTermMemory["facts"] {
  const q = query.toLowerCase();
  const scored = ltm.facts.map((f) => {
    let s = 0;
    if (f.text.toLowerCase().includes(q)) s += 2;
    for (const t of f.tags) {
      if (q.includes(t.toLowerCase()) || t.toLowerCase().includes(q)) s += 1;
    }
    return { f, s };
  });
  return scored
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, limit)
    .map((x) => x.f);
}

export function rememberEvent(mem: MemorySystem, nowMs: number, text: string, salience: number): MemorySystem {
  const short = pushShortTerm(mem.short, nowMs, text, salience);
  const { stm, salient } = consolidateToSalient(short, mem.salient, nowMs);
  let long = mem.long;
  if (salience >= 0.75) {
    long = addLongTermFact(long, text, extractMentionedIds(text), nowMs);
  }
  return { short: stm, salient, long };
}
