import { wrap1440 } from '../constants';
import type { DayAnchors, NightPlan, SleepBlock, SleepDayPlan, SleepRules, Span } from './solverTypes';

const FULL_NAP_MIN = 90;
const LIGHT_NAP_MIN = 25;
const LIGHT_DEFICIT_MIN = 45;
const MIN_NAP_MIN = 20;
const MIN_REST_MIN = 15;
const MAX_REST_MIN = 90;
const LADDER = [90, 60, 45, 25, 20, 15];

/** First start at or after `fromMin` that keeps `gapMin` from every busy span and ends in time. */
export function placeEarliest(
  fromMin: number,
  latestEndMin: number,
  durationMin: number,
  busy: Span[],
  gapMin: number
): number | null {
  let t = fromMin;
  for (const [s, e] of [...busy].sort((a, b) => a[0] - b[0])) {
    if (t < e + gapMin && t + durationMin > s - gapMin) t = e + gapMin;
  }
  return t + durationMin <= latestEndMin ? t : null;
}

/** The desired length, else the next shorter rung that fits. */
export function fitLadder(
  fromMin: number,
  latestEndMin: number,
  desiredMin: number,
  floorMin: number,
  busy: Span[],
  gapMin: number
): SleepBlock | null {
  for (const durationMin of [desiredMin, ...LADDER.filter((r) => r < desiredMin)]) {
    if (durationMin < floorMin) break;
    const startMin = placeEarliest(fromMin, latestEndMin, durationMin, busy, gapMin);
    if (startMin !== null) return { startMin, durationMin };
  }
  return null;
}

/** Night from `eve`'s Isha to `morning`'s Fajr, measured in real elapsed minutes. */
export function solveNight(eve: DayAnchors, morning: DayAnchors, rules: SleepRules): NightPlan {
  const dstShiftMin = morning.utcOffsetMin - eve.utcOffsetMin;
  const lead = morning.isFasting ? rules.fastingWakeLeadMin : rules.normalWakeLeadMin;
  // Both on the evening's timeline: the wake-up is past 1440.
  const wakeAbs = morning.fajrMin - lead + 1440;
  const delay = morning.isRamadan ? rules.taraweehBedMin : rules.bedAfterIshaMin;
  const earliestAbs = Math.max(
    eve.ishaMin + delay,
    eve.ishaEndMin + rules.gapMin,
    ...eve.eventBusy.map(([, end]) => end + rules.gapMin)
  );
  const availableNightMin = Math.max(0, wakeAbs - dstShiftMin - earliestAbs);
  const target = rules.targetSleepMin;
  const nightSleepMin = Math.min(availableNightMin, target);
  const deficitMin = target - nightSleepMin;
  const bedAbs =
    availableNightMin >= target
      ? wakeAbs - dstShiftMin - target
      : availableNightMin > 0
        ? earliestAbs
        : wakeAbs;
  return {
    mode:
      deficitMin <= rules.shortfallToleranceMin
        ? 'long_night'
        : availableNightMin >= rules.shortNightMin
          ? 'medium_night'
          : 'short_night',
    wakeMin: wrap1440(wakeAbs),
    earliestBedtimeMin: wrap1440(earliestAbs),
    bedtimeMin: wrap1440(bedAbs),
    availableNightMin,
    nightSleepMin,
    deficitMin,
    dstShiftMin,
  };
}

function placeNap(day: DayAnchors, rules: SleepRules, needMin: number): SleepBlock | null {
  let desired = needMin > LIGHT_DEFICIT_MIN ? FULL_NAP_MIN : needMin > 0 ? LIGHT_NAP_MIN : rules.sunnahNapMin;
  if (desired <= 0) return null;
  if (day.isWorkDay) {
    if (rules.workDayNapPolicy === 'skip') return null;
    desired = Math.min(desired, LIGHT_NAP_MIN);
  }
  // 'nap_25' is a break during work, so only 'after_work' treats work hours as busy.
  const afterWork = day.isWorkDay && rules.workDayNapPolicy === 'after_work';
  const from = Math.max(day.dhuhrMin + 35, day.dhuhrEndMin + rules.gapMin, afterWork ? day.workEndMin + rules.gapMin : 0);
  const latestEnd = afterWork ? day.maghribMin - 45 : Math.min(day.asrMin - 15, day.maghribMin - 45);
  const busy = [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...(afterWork ? day.workBusy : [])];
  return fitLadder(from, latestEnd, desired, Math.min(desired, MIN_NAP_MIN), busy, rules.gapMin);
}

/** Post-Fajr recovery: after the morning sun when there is one, otherwise before sunrise. */
function placeRest(day: DayAnchors, rules: SleepRules, needMin: number): SleepBlock | null {
  const sunEnd = day.morningSunEndMin;
  const from = (sunEnd ?? day.fajrEndMin) + rules.gapMin;
  const latestEnd =
    sunEnd === null ? day.sunriseMin : Math.min(day.dhuhrMin - rules.gapMin, day.sunriseMin + 240);
  const desired = Math.min(needMin, MAX_REST_MIN, latestEnd - from);
  if (desired < MIN_REST_MIN) return null;
  const busy = [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...day.workBusy];
  return fitLadder(from, latestEnd, desired, MIN_REST_MIN, busy, rules.gapMin);
}

/** The night before `day`, then `day`'s recovery sleep: nap first, post-Fajr rest for the remainder. */
export function solveSleepDay(eve: DayAnchors, day: DayAnchors, rules: SleepRules): SleepDayPlan {
  const night = solveNight(eve, day, rules);
  const needMin = night.mode === 'long_night' ? 0 : night.deficitMin;
  const nap = placeNap(day, rules, needMin);
  const rest =
    night.mode === 'short_night' ? placeRest(day, rules, needMin - (nap?.durationMin ?? 0)) : null;
  return { night, nap, rest };
}
