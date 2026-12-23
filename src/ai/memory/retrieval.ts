import { normalizePhrase, trigramSimilarity } from '../egyptian/normalize';
import type { AiMemory, AiMemoryKind } from './memorySchema';

export const MEMORY_CHAR_BUDGET = 900;
export const RELEVANT_MEMORY_LIMIT = 6;
const MEMORY_LINE_CAP = 180;

const STOP = new Set(['في', 'من', 'علي', 'الي', 'عن', 'مع', 'هل', 'ما', 'the', 'a', 'to', 'of', 'and', 'is']);
const KIND_WEIGHT: Record<AiMemoryKind, number> = { correction: 1.4, rule: 1.2, preference: 1, fact: 0.8 };

function tokens(text: string): string[] {
  return normalizePhrase(text).split(' ').filter((word) => word.length > 1 && !STOP.has(word)).flatMap((word) => {
    const stem = word.replace(/^[بهم]?(?:ال)|^[بهم](?=.{4})/u, '').replace(/(?:ني|ها|هم)$/u, '');
    return stem.length > 2 && stem !== word ? [word, stem] : [word];
  });
}

function impliedWords(snapshot?: Record<string, unknown>): string[] {
  if (!snapshot) return [];
  const fasting = snapshot.fasting as { today?: boolean; tomorrow?: boolean } | undefined;
  const meds = (snapshot.meds as Array<{ name?: string }> | undefined) ?? [];
  return [
    ...(fasting?.today || fasting?.tomorrow ? ['صيام', 'سحور', 'افطار', 'مغرب'] : []),
    ...meds.flatMap((med) => (med.name ? tokens(med.name) : [])),
    ...((snapshot.sun as unknown[] | undefined)?.some(Boolean) ? ['شمس'] : []),
  ];
}

function isPriorityMemory(memory: AiMemory): boolean {
  return Boolean(memory.pinned) || memory.kind === 'correction';
}

function dedupePool(pool: AiMemory[]): AiMemory[] {
  const byNorm = new Map<string, AiMemory>();
  for (const memory of pool) {
    const norm = normalizePhrase(memory.text);
    if (!norm) continue;
    const prev = byNorm.get(norm);
    if (!prev || (isPriorityMemory(memory) && !isPriorityMemory(prev))) {
      byNorm.set(norm, memory);
    }
  }
  return [...byNorm.values()];
}

/**
 * Memory v2 injection ranking:
 * 1) Pinned rows and corrections first.
 * 2) Up to 6 most relevant remaining rows by token/trigram/recency score.
 * 3) Capped to ~900 characters so prompts stay lean; the rest remain searchable via search_memory.
 */
export function rankMemories(
  query: string,
  snapshot: Record<string, unknown> | undefined,
  limit: number,
  pool: AiMemory[],
  charBudget = MEMORY_CHAR_BUDGET,
): AiMemory[] {
  if (limit <= 0 || charBudget <= 0 || pool.length === 0) return [];
  const normalized = normalizePhrase(query);
  const q = new Set([...tokens(query), ...impliedWords(snapshot)]);
  const unique = dedupePool(pool);

  const priority = unique
    .filter(isPriorityMemory)
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.lastUsedAt - a.lastUsedAt);

  const relevantCap = Math.min(limit, RELEVANT_MEMORY_LIMIT);
  const relevant = unique
    .filter((m) => !isPriorityMemory(m))
    .flatMap((memory) => {
      const text = normalizePhrase(memory.text);
      const trigger = memory.trigger ?? '';
      const triggerHit = tokens(trigger).some((token) => q.has(token)) ? 2 : 0;
      const hits = new Set(tokens(`${memory.text} ${trigger}`));
      const overlap = [...hits].filter((token) => q.has(token)).length;
      const fallback = overlap
        ? 0
        : 2 * Math.max(trigramSimilarity(normalized, text), trigramSimilarity(normalized, normalizePhrase(trigger)));
      const age = memory.lastUsedAt ? Math.max(0, Date.now() - memory.lastUsedAt) / 86_400_000 : 365;
      const base = memory.kind === 'rule' ? 0.3 : 0;
      const score =
        (overlap + fallback + triggerHit + base) * KIND_WEIGHT[memory.kind] * (0.5 + memory.confidence / 2) +
        0.2 / (1 + age / 30);
      return score > 0.25 ? [{ memory, score }] : [];
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, relevantCap)
    .map(({ memory }) => memory);

  const ordered = [...priority, ...relevant].slice(0, limit);
  const selected: AiMemory[] = [];
  let usedChars = 0;
  for (const memory of ordered) {
    const cost = Math.min(memory.text.length, MEMORY_LINE_CAP);
    if (selected.length > 0 && usedChars + cost > charBudget) break;
    selected.push(memory);
    usedChars += cost;
  }
  return selected;
}
