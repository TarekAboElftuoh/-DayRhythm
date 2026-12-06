import { enforceCoreFloor } from './coreFloor';
import { solveNight } from './nightWindow';
import { MIN_REST_MIN, placeNap, placeRest } from './restPlacement';
import type { DayAnchors, NightPlan, SleepDayPlan, SleepRules } from './solverTypes';
import { plannedNapCredit } from './strategyPolicy';

export { solveNight } from './nightWindow';

/** The night before `day`, then `day`'s recovery sleep: nap first, post-Fajr rest for the remainder. */
export function solveSleepDay(
  eve: DayAnchors,
  day: DayAnchors,
  rules: SleepRules,
  context: { nextDay?: DayAnchors; nextBedAbs?: number; previousNight?: NightPlan } = {}
): SleepDayPlan {
  const nextBedAbs = context.nextBedAbs ?? solveNight(day, context.nextDay ?? day, rules).bedAbsMin;
  const biphasicNap = plannedNapCredit(rules) > 0 ? placeNap(day, rules, 0, nextBedAbs, null) : null;
  const night = solveNight(eve, day, rules, biphasicNap?.sleepMin, context.previousNight);
  const { core, ...coreStatus } = enforceCoreFloor(day, rules, night.sleepMin);
  const needMin = night.deficitMin - (core?.sleepMin ?? 0);
  const nap = core ? placeNap(day, rules, needMin, nextBedAbs, core) :
    biphasicNap ?? placeNap(day, rules, needMin, nextBedAbs, null);
  const restNeed = needMin - (nap?.sleepMin ?? 0);
  const rest = core ?? (restNeed >= MIN_REST_MIN ? placeRest(day, rules, restNeed) : null);
  return { night, nap, rest, ...coreStatus };
}
