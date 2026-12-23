import { describe, expect, it } from 'vitest';
import holdout from './egyptianHoldout.json';
import { normalizePhrase, trigramSimilarity } from '../egyptian/normalize';
import type { EgyptianParseContext } from '../egyptian/parse';
import { routeTierZero } from '../router/aliasRouter';

const context: EgyptianParseContext = {
  nowMs: Date.parse('2026-12-22T12:10:00Z'), timeZone: 'Africa/Cairo',
  waking: { start: 390, end: 1410 },
  prayers: [
    { id: 'fajr', adhanMinutes: 313 }, { id: 'dhuhr', adhanMinutes: 713 },
    { id: 'asr', adhanMinutes: 881 }, { id: 'maghrib', adhanMinutes: 1020 }, { id: 'isha', adhanMinutes: 1102 },
  ],
};

// Expected payloads for Appendix A intents that the current Tier-0 can return.
// A new Tier-0 tool must add its matching rows here before it can pass the gate.
const expectedArgs: Record<string, Record<string, unknown>> = {
  H08: { operation: 'create', title: 'أجيب عيش', scheduledDate: '2026-12-22', prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 0 } },
  H09: { operation: 'complete', taskId: 't1' },
  H10: { operation: 'create', title: 'أغسل العربية', scheduledDate: '2026-12-26' },
  H11: { operation: 'delete', taskId: 't1' },
  H12: { operation: 'create', title: 'review الـ report', scheduledDate: '2026-12-23', scheduledTime: '10:00', priority: 'high' },
  H13: { operation: 'create', title: 'أراجع المصاريف', recurrence: { freq: 'weekly', byWeekday: [0] } },
  H19: { operation: 'add_cups', cups: 1 },
  H21: { operation: 'add_cups', cups: 3 },
  H22: { operation: 'undo_last' },
  H27: { focusActions: [{ operation: 'start', minutes: 50 }] },
  H47: { query: 'نومي' },
  H48: { dateIso: '2026-12-23' },
  H49: { dateIso: '2026-12-25' },
  H50: { metric: 'water', rangeDays: 7 },
  H51: { metric: 'meds', rangeDays: 10 },
};

describe('Appendix A holdout', () => {
  it('keeps all 60 phrases distinct from seed phrases after normalization', async () => {
    const { default: seeds } = await import('./egyptianSeeds.json');
    expect(holdout.map(({ id }) => id)).toEqual(Array.from({ length: 60 }, (_, i) => `H${String(i + 1).padStart(2, '0')}`));
    const norms = seeds.map(({ id, text }) => ({ id, norm: normalizePhrase(text) }));
    for (const row of holdout) {
      const norm = normalizePhrase(row.text);
      for (const seed of norms) {
        expect(trigramSimilarity(norm, seed.norm), `${row.id} and ${seed.id}`).toBeLessThanOrEqual(0.8);
      }
    }
  });

  it('produces zero wrong actions or cards for ASK/NONE across all 60 phrases', () => {
    let matches = 0;
    for (const row of holdout) {
      const hit = routeTierZero(row.text, context);
      if (hit.kind !== 'command') continue;
      matches++;
      expect(hit.command.tool, row.id).toBe(row.tool);
      expect(hit.command.args, row.id).toEqual(expectedArgs[row.id]);
    }
    console.info(`Appendix A: ${matches}/${holdout.length} commands matched, zero wrong actions`);
  });
});
