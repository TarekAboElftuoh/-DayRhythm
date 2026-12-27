import { planCupCounts, placeCups } from './cupPlacer';
import type { hydrationRules } from './hydrationRules';

const BOUNDARIES = [0.125, 0.375, 0.6875];
const WEIGHTS = [27, 33, 27, 13];
const OVERFLOW = [0, 1, 2, 3];

export function normalCurve(
  target: number,
  morningWake: number,
  bed: number,
  gaps: readonly number[],
  { steps }: ReturnType<typeof hydrationRules>,
): number[] {
  let cups: number[] = [];
  for (const buffer of [150, 120]) {
    const cutoff = bed - buffer;
    const wake = steps(morningWake + 5, cutoff, true)[0]?.minute;
    if (wake === undefined) continue;
    const boundaries = BOUNDARIES.map((fraction) => morningWake + (cutoff - morningWake) * fraction);
    for (const gap of gaps) {
      const available = steps(wake + gap, cutoff);
      const windows = OVERFLOW.map((i) => available.filter(({ minute }) =>
        minute >= (boundaries[i - 1] ?? -Infinity) && minute < (boundaries[i] ?? Infinity),
      ));
      const counts = planCupCounts(target, WEIGHTS, windows, gap, OVERFLOW, [1, 0, 0, 0]);
      cups = [wake, ...placeCups(windows, counts.map((count, i) => count - Number(i === 0)), gap).flat()];
      if (cups.length === target) return cups;
    }
  }
  return cups;
}
