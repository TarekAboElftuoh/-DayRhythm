/** Test-only: the fixed state of Appendix A and the vectors computed by `scripts/ai-gate/embed.py`. */
import holdout from '../seed/egyptianHoldout.json';
import rawSeeds from '../seed/egyptianSeeds.json';
import { rankTools, registryTool } from './semanticRouter';
import type { SlotContext } from './slotBuilders';

export { holdout };
export const seeds = rawSeeds.map(({ text, tool }) => ({ text, tool: registryTool(tool) }));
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
