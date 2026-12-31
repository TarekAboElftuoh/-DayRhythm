import { SLEEP_TIMING, type DayAnchors, type SleepBlock, type SleepRules, type Span } from './solverTypes';
import { plannedNapCredit } from './strategyPolicy';

const FULL_NAP_MIN = 90;
const LIGHT_NAP_MIN = 25;
const LIGHT_DEFICIT_MIN = 45;
export const MIN_REST_MIN = 20;
const LADDER = [90, 25, 20];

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

/** Try physiological sleep lengths at or below the request, including latency in the slot. */
function fitLadder(
  fromMin: number,
  latestEndMin: number,
  desiredMin: number,
  busy: Span[],
  rules: SleepRules
): SleepBlock | null {
  const latency = rules.napLatencyMin ?? SLEEP_TIMING.napLatencyMin;
  for (const sleepMin of LADDER) {
    if (sleepMin > desiredMin) continue;
    const durationMin = sleepMin + latency;
    const startMin = placeEarliest(fromMin, latestEndMin, durationMin, busy, rules.gapMin);
    if (startMin !== null) return { startMin, durationMin, sleepMin };
  }
  return null;
}

export function placeNap(
  day: DayAnchors, rules: SleepRules, needMin: number, nextBedAbs: number, core: SleepBlock | null
): SleepBlock | null {
  const sunnah = (rules.sleepStrategy ?? SLEEP_TIMING.sleepStrategy) === 'night_only_strict' ? 0 : rules.sunnahNapMin;
  const recovery = needMin > LIGHT_DEFICIT_MIN ? FULL_NAP_MIN : needMin >= MIN_REST_MIN ? LIGHT_NAP_MIN : 0;
  let desired = Math.max(plannedNapCredit(rules), recovery) || sunnah;
  if (desired < MIN_REST_MIN) return null;
  if (day.isWorkDay) {
    if (rules.workDayNapPolicy === 'skip') return null;
    // A night shift leaves the daytime free, so the short work-break cap doesn't apply.
    if (!day.overnightShift) desired = Math.min(desired, LIGHT_NAP_MIN);
  }
  // 'nap_25' is a break during work, so only 'after_work' treats work hours as busy.
  // A night shift gets the long nap instead of a break, so that one stays off the shift too.
  const afterWork = day.isWorkDay && rules.workDayNapPolicy === 'after_work';
  const from = Math.max(day.dhuhrMin + 35, day.dhuhrEndMin + rules.gapMin, afterWork ? day.workEndMin + rules.gapMin : 0);
  const latestEnd = Math.min(day.asrMin - 15, day.maghribMin - 45, day.dhuhrMin + 240, nextBedAbs - 360);
  const busy = [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...(afterWork || day.overnightShift ? day.workBusy : [])];
  if (core) busy.push([core.startMin, core.startMin + core.durationMin]);
  return fitLadder(from, latestEnd, desired, busy, rules);
}

/** Post-Fajr recovery: after the morning sun when there is one, otherwise before sunrise. */
export function placeRest(day: DayAnchors, rules: SleepRules, needMin: number): SleepBlock | null {
  const sunEnd = day.morningSunEndMin;
  const from = Math.max(
    day.fajrEndMin + (rules.postFajrDelayMin ?? SLEEP_TIMING.postFajrDelayMin),
    sunEnd === null ? 0 : sunEnd + rules.gapMin
  );
  const latestEnd =
    sunEnd === null ? day.sunriseMin - 10 : Math.min(day.dhuhrMin - rules.gapMin, day.sunriseMin + 120);
  const busy = [...day.prayerBusy, ...day.sunBusy, ...day.eventBusy, ...day.workBusy];
  return fitLadder(from, latestEnd, needMin, busy, rules);
}
