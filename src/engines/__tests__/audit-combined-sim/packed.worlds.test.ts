/** Packed days (25 tasks, 5 prayers, 4 doses, 6 habits, 2 events, water) in 7 cities, checked as one system. */
import { describe, expect, it } from 'vitest';
import { badNumbers, conservationProblems, eventProblems, freeWindowProblems, suggestionProblems, wallProblems } from './invariants.test-helpers';
import { buildDay, CITIES, DATES, makeWorld, type World } from './world.test-helpers';

const problemsOf = (w: World): string[] => {
  const day = buildDay(w);
  return [
    ...badNumbers(day.plan, 'plan'), ...badNumbers(day.model), ...conservationProblems(w, day),
    ...wallProblems(w, day), ...eventProblems(w, day), ...freeWindowProblems(w, day), ...suggestionProblems(w, day),
  ].map((p) => `seed ${w.seed} ${w.location.id} ${w.iso} now ${w.nowMin}: ${p}`);
};

describe('packed day, whole pipeline', { timeout: 20_000 }, () => {
  it('keeps every rule in every city on every special date', () => {
    const cities = Object.values(CITIES);
    const problems = cities.flatMap((location, c) => DATES.flatMap((iso, i) => problemsOf(makeWorld(1000 + c * 50 + i, { location, iso }))));
    expect(problems).toEqual([]);
  });

  it('keeps every rule in 300 random worlds', () => {
    expect(Array.from({ length: 300 }, (_, i) => problemsOf(makeWorld(i + 1))).flat()).toEqual([]);
  });

  it('gives the same day twice for the same input, and never edits its input', () => {
    for (let seed = 1; seed <= 25; seed++) {
      const w = makeWorld(seed);
      const before = JSON.stringify(w);
      expect(JSON.stringify(buildDay(w).model)).toBe(JSON.stringify(buildDay(w).model));
      expect(JSON.stringify(w)).toBe(before);
    }
  });

  it('really is packed: the worlds reach prayers, sleep, the tray, suggestions and fasting', () => {
    const seen = { placed: 0, tray: 0, suggested: 0, prayer: 0, sleep: 0, fasting: 0, nap: 0, work: 0 };
    for (let seed = 1; seed <= 300; seed++) {
      const w = makeWorld(seed);
      const { model, plan } = buildDay(w);
      seen.placed += model.placedBlocks.length;
      seen.tray += model.unplacedBlocks.length;
      seen.suggested += model.unplacedBlocks.filter((u) => u.suggestedSlot).length;
      seen.prayer += model.unplacedBlocks.filter((u) => u.conflictKind === 'prayer').length;
      seen.sleep += model.unplacedBlocks.filter((u) => u.conflictKind === 'sleep').length;
      seen.nap += model.unplacedBlocks.filter((u) => u.conflictKind === 'nap').length;
      seen.fasting += plan.isFastingToday ? 1 : 0;
      seen.work += w.profile.workEnabled ? 1 : 0;
    }
    expect(seen.placed).toBeGreaterThan(3000);
    expect(seen.tray).toBeGreaterThan(3000);
    expect(seen.suggested).toBeGreaterThan(500);
    for (const kind of ['prayer', 'sleep', 'nap', 'fasting', 'work'] as const) expect(seen[kind], kind).toBeGreaterThan(20);
  });
});
