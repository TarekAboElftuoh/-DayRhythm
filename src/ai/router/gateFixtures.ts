/** Test-only: the fixed state of Appendix A and the vectors computed by `scripts/ai-gate/embed.py`. */
import holdout from '../seed/egyptianHoldout.json';
import { seedSet } from '../seed/seedSet';
import { rankTools, registryTool } from './semanticRouter';
import type { SlotContext } from './slotBuilders';

export { holdout };
export const seeds = seedSet.map(({ text, tool, group }) => ({ text, tool: registryTool(tool), group }));
export const toolOf = registryTool;
export const isAction = (tool: string) => tool !== 'ASK' && tool !== 'NONE';

export function stateFor(id: string): SlotContext {
  const n = Number(id.slice(1));
  const focus = (n >= 28 && n <= 30) || n === 53;
  return {
    nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo', waking: { start: 390, end: 1410 },
    runtime: {
      ...(focus ? { pomodoro: (n === 29 ? { isRunning: false, focusSession: { phase: 'paused' } } : { isRunning: true }) as never } : {}),
      ...(n >= 31 && n <= 34 ? { activeAlert: { occurrenceKey: 'water-1', title: 'ميه' } } : {}),
    },
  };
}

export function rankerFrom(vectors: Record<string, number[]>) {
  const passages = seeds.map((s) => vectors[`passage: ${s.text}`]);
  return (text: string) => rankTools(vectors[`query: ${text}`], seeds, passages);
}

/**
 * Each seed ranked without its own frame `group`, so no near-copy of it stays in the index.
 * `prep` rewrites both sides. A row whose rewritten text equals the query is left out too.
 */
export function groupedRanks(vectors: Record<string, number[]>, prep: (text: string) => string = (text) => text) {
  const texts = seeds.map((s) => prep(s.text));
  const vector = (key: string) => {
    if (!vectors[key]) throw new Error(`no vector for "${key}": re-run scripts/ai-gate/embed.py`);
    return vectors[key];
  };
  const passages = texts.map((text) => vector(`passage: ${text}`));
  return seeds.map((seed, i) => {
    const keep = seeds.map((other, j) => other.group !== seed.group && texts[j] !== texts[i]);
    return rankTools(vector(`query: ${texts[i]}`), seeds.filter((_, j) => keep[j]), passages.filter((_, j) => keep[j]));
  });
}
