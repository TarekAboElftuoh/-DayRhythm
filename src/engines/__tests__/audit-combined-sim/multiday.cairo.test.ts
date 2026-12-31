/** Three weeks in Cairo over both clock changes. Every screen, the PC and the phone must tell the same story each day. */
import { describe, expect, it } from 'vitest';
import { DAYS, live, startWorld } from './multiday.run.test-helpers';

const RUNS: Array<[string, ...Parameters<typeof startWorld>]> = [
  ['spring clock change and month end', 1, 'cairo', '2026-04-16', { workEnabled: true }],
  ['autumn clock change', 2, 'cairo', '2026-10-20', { adhanLeadMinutes: 10 }],
];

describe('three weeks with every system on', () => {
  it.each(RUNS)('%s', (_name, ...world) => {
    const run = live(startWorld(...world));
    expect(run.problems).toEqual([]);
    expect(run.rang).toBeGreaterThan(DAYS * 12);
    expect(run.doses).toBeGreaterThan(DAYS);
    expect(run.end.tasks.length).toBeGreaterThan(30);
  }, 30_000);
});
