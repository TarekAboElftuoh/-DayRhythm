/** Three weeks of fasting. Every screen, the PC and the phone must tell the same story each day. */
import { describe, expect, it } from 'vitest';
import { DAYS, live, startWorld } from './multiday.run.test-helpers';

const RUNS: Array<[string, ...Parameters<typeof startWorld>]> = [
  ['Ramadan into Eid', 3, 'cairo', '2026-03-05', { suhoorLeadMinutes: 60 }],
  ['Mondays and Thursdays over the new year', 4, 'makkah', '2026-12-20', { fastingDays: [1, 4] }],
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
