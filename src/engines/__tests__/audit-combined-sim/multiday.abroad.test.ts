/** Three weeks far from Cairo. Every screen, the PC and the phone must tell the same story each day. */
import { describe, expect, it } from 'vitest';
import { DAYS, live, startWorld } from './multiday.run.test-helpers';

const RUNS: Array<[string, ...Parameters<typeof startWorld>]> = [
  ['New York clock change', 5, 'newYork', '2026-02-27', { sleepTargetMinutes: 420 }],
  ['half-hour zone, leap day', 6, 'kolkata', '2028-02-15', { workEnabled: true, workStart24: '08:30', workEnd24: '14:00' }],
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
