/** P4.5 accuracy gate. Runs only in `ai-models.yml`, where AI_GATE_VECTORS points at real e5 vectors. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { confidentTool, rankTools, ROUTER_THRESHOLDS } from './semanticRouter';
import { buildSlots } from './slotBuilders';
import { holdout, isAction, rankerFrom, seeds, stateFor, toolOf } from './gateFixtures';

const path = process.env.AI_GATE_VECTORS;
const one = (listKey: string, operation: string, extra: object = {}) => ({ [listKey]: [{ operation, ...extra }] });
const alarm = (operation: string, extra: object = {}) => one('alarmActions', operation, extra);
const key = { occurrenceKey: 'water-1' };

/** The only commands Tier-1 may produce. Anything else, on any row, is a wrong hit. */
const ALLOWED: Record<string, object> = {
  H19: one('hydrationActions', 'add_cups', { cups: 1 }), H21: one('hydrationActions', 'add_cups', { cups: 3 }),
  H22: one('hydrationActions', 'undo_last'), H27: one('focusActions', 'start', { minutes: 50 }),
  H28: one('focusActions', 'pause'), H29: one('focusActions', 'resume'), H30: one('focusActions', 'extend5'),
  H31: alarm('dismiss_active', key), H32: alarm('snooze_active', { ...key, minutes: 10 }),
  H33: alarm('snooze_active', { ...key, minutes: 15 }), H34: alarm('dismiss_all'),
  H35: one('shieldActions', 'enable'), H36: one('shieldActions', 'snooze', { minutes: 60 }),
  H48: { dateIso: '2026-12-23' }, H49: { dateIso: '2026-12-25' }, H50: { metric: 'water', rangeDays: 7 },
};

describe.skipIf(!path)('Tier-1 accuracy gate', () => {
  const vectors = path ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, number[]>) : {};

  it('prints thresholds chosen from the seeds only (leave one out)', () => {
    const passages = seeds.map((s) => vectors[`passage: ${s.text}`]);
    // Production compares a query vector with passage vectors, so do the same here.
    const ranked = seeds.map((seed, i) => rankTools(vectors[`query: ${seed.text}`],
      seeds.filter((__, j) => j !== i), passages.filter((__, j) => j !== i)));
    let best = { score: 1, margin: 0, coverage: 0, precision: 1 };
    for (let score = 0.8; score <= 0.97; score += 0.005) {
      for (let margin = 0; margin <= 0.05; margin += 0.0025) {
        const hits = ranked.map((r, i) => [confidentTool(r, { score, margin, llmFloor: 0 }), seeds[i].tool])
          .filter(([tool]) => tool);
        const precision = hits.filter(([tool, want]) => tool === want).length / (hits.length || 1);
        if (precision >= 0.99 && hits.length / seeds.length > best.coverage) {
          best = { score, margin, coverage: hits.length / seeds.length, precision };
        }
      }
    }
    console.info('thresholds from seeds', JSON.stringify(best), 'shipped', JSON.stringify(ROUTER_THRESHOLDS));
  });

  it('has no wrong hit and at least 90% tool accuracy on the holdout', () => {
    const rank = rankerFrom(vectors);
    const rows = holdout.filter((row) => isAction(row.tool));
    const missed = rows.filter((row) => rank(row.text)[0].tool !== toolOf(row.tool)).map((row) => row.id);
    const wrong: string[] = [];
    let hits = 0;
    for (const row of holdout) {
      const tool = confidentTool(rank(row.text));
      const command = tool ? buildSlots(tool, row.text, stateFor(row.id)) : undefined;
      if (!command) continue;
      if (command.tool === toolOf(row.tool) && JSON.stringify(command.args) === JSON.stringify(ALLOWED[row.id])) hits++;
      else wrong.push(row.id);
    }
    const accuracy = (rows.length - missed.length) / rows.length;
    console.info(`tool accuracy ${(accuracy * 100).toFixed(1)}% (missed ${missed.join(' ')}); Tier-1 hits ${hits}; wrong ${wrong.join(' ') || 'none'}`);
    expect(wrong).toEqual([]);
    expect(accuracy).toBeGreaterThanOrEqual(0.9);
  });
});
