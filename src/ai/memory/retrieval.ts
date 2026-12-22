import { normalizePhrase, trigramSimilarity } from '../egyptian/normalize';
import type { AiMemory, AiMemoryKind } from '../memoryStore';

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
    ...meds.flatMap((med) => med.name ? tokens(med.name) : []),
    ...((snapshot.sun as unknown[] | undefined)?.some(Boolean) ? ['شمس'] : []),
  ];
}

export function rankMemories(query: string, snapshot: Record<string, unknown> | undefined, limit: number, pool: AiMemory[]): AiMemory[] {
  const normalized = normalizePhrase(query);
  const q = new Set([...tokens(query), ...impliedWords(snapshot)]);
  const seen = new Set<string>();
  return pool.flatMap((memory) => {
    const text = normalizePhrase(memory.text);
    if (seen.has(text)) return [];
    seen.add(text);
    const trigger = memory.trigger ?? '';
    const triggerHit = tokens(trigger).some((token) => q.has(token)) ? 2 : 0;
    const hits = new Set(tokens(`${memory.text} ${trigger}`));
    const overlap = [...hits].filter((token) => q.has(token)).length;
    const fallback = overlap ? 0 : 2 * Math.max(trigramSimilarity(normalized, text), trigramSimilarity(normalized, normalizePhrase(trigger)));
    const age = memory.lastUsedAt ? Math.max(0, Date.now() - memory.lastUsedAt) / 86_400_000 : 365;
    const base = memory.kind === 'rule' || memory.kind === 'correction' ? 0.3 : 0;
    const score = (overlap + fallback + triggerHit + base) * KIND_WEIGHT[memory.kind] * (0.5 + memory.confidence / 2) +
      0.2 / (1 + age / 30);
    return score > 0.25 ? [{ memory, score }] : [];
  }).sort((a, b) => b.score - a.score).slice(0, limit).map(({ memory }) => memory);
}
