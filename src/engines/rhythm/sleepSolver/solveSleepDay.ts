import { solveNight } from './nightWindow';
import { placeNap, placeRest } from './restPlacement';
import type { DayAnchors, SleepDayPlan, SleepRules } from './solverTypes';

export { solveNight } from './nightWindow';

/** The night before `day`, then `day`'s recovery sleep: nap first, post-Fajr rest for the remainder. */
export function solveSleepDay(eve: DayAnchors, day: DayAnchors, rules: SleepRules): SleepDayPlan {
  const night = solveNight(eve, day, rules);
  const needMin = night.mode === 'long_night' ? 0 : night.deficitMin;
  const nap = placeNap(day, rules, needMin);
  const rest =
    night.mode === 'short_night' ? placeRest(day, rules, needMin - (nap?.durationMin ?? 0)) : null;
  return { night, nap, rest };
}
