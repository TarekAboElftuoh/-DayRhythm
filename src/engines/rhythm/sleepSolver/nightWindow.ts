import { wrap1440 } from '../constants';
import { nightTimeline } from './elapsedTime';
import { SLEEP_TIMING, type DayAnchors, type NightPlan, type SleepRules } from './solverTypes';
import { continuityBed, nightCreditTarget } from './strategyPolicy';

const MIN_NIGHT_SLEEP_MIN = 90;

/** Up this long before work or an event that starts ahead of the usual wake. */
const EARLY_START_LEAD_MIN = 15;

/** Never before midnight: a wrapped wake would read as "asleep until 23:30 today". */
export function wakeWallMin(day: DayAnchors, rules: SleepRules): number {
  return Math.max(0, day.fajrMin - (day.isFasting ? rules.fastingWakeLeadMin : rules.normalWakeLeadMin));
}

/** Night from `eve`'s Isha to `morning`'s Fajr, measured in real elapsed minutes. */
export function solveNight(
  eve: DayAnchors,
  morning: DayAnchors,
  rules: SleepRules,
  napCredit = 0,
  previous?: NightPlan
): NightPlan {
  const clock = nightTimeline(eve, morning);
  let wakeReal = clock.morningReal(wakeWallMin(morning, rules));
  const fajrReal = clock.morningReal(morning.fajrMin);
  const latency = rules.sleepLatencyMin ?? SLEEP_TIMING.sleepLatencyMin;
  const buffer = rules.postEventBufferMin ?? SLEEP_TIMING.postEventBufferMin;
  const windDown = rules.postIshaWindDownMin ?? SLEEP_TIMING.postIshaWindDownMin;
  const afterIsha = clock.eveReal(eve.ishaEndMin) + Math.max(windDown, rules.gapMin);
  const afterTaraweeh = morning.isRamadan ? clock.eveReal(eve.ishaMin) + rules.taraweehBedMin : afterIsha;
  let earliestBedRealMin = Math.max(afterIsha, afterTaraweeh);
  const blocks = ([[eve, clock.eveReal], [morning, clock.morningReal]] as const).flatMap(([day, toReal]) =>
    [...day.workBusy, ...day.eventBusy].map(([start, end]) => [toReal(start), toReal(end) + buffer] as const)
  ).filter(([start]) => start < wakeReal).sort((a, b) => a[0] - b[0]);
  // The night normally follows the last block. When a block near dawn leaves no sleep after it (work at 05:00),
  // the night comes before that block and ends early enough to get up for it.
  const minNight = latency + MIN_NIGHT_SLEEP_MIN;
  const midnight = clock.eveReal(1440);
  let before: { bed: number; wake: number } | null = null;
  // Invariant: `earliestBedRealMin` is the first free minute after every block seen so far.
  for (const [start, end] of blocks) {
    const wake = start - EARLY_START_LEAD_MIN;
    const longest = before ? before.wake - before.bed : minNight - 1;
    if (wake >= midnight && wake - earliestBedRealMin > longest) before = { bed: earliestBedRealMin, wake };
    earliestBedRealMin = Math.max(earliestBedRealMin, end);
  }
  if (before && wakeReal - earliestBedRealMin < minNight) {
    earliestBedRealMin = before.bed;
    wakeReal = before.wake;
  }
  const availableNightMin = Math.max(0, wakeReal - earliestBedRealMin);
  const desiredBed = Math.max(earliestBedRealMin, wakeReal - nightCreditTarget(rules, napCredit) - latency);
  const earliestContinuousBedRealMin = continuityBed(
    earliestBedRealMin, wakeReal, fajrReal, latency, rules, previous
  );
  let bedRealMin = availableNightMin > latency ? Math.max(desiredBed, earliestContinuousBedRealMin) : wakeReal;
  let durationMin = wakeReal - bedRealMin;
  let sleepMin = Math.max(0, durationMin - latency);
  // Under one 90-min cycle the alarm lands in deep sleep: skip it and let the daytime core cover it.
  if (sleepMin > 0 && sleepMin < MIN_NIGHT_SLEEP_MIN) {
    bedRealMin = wakeReal;
    durationMin = 0;
    sleepMin = 0;
  }
  const deficitMin = Math.max(0, rules.targetSleepMin - sleepMin);
  const bedAbsMin = clock.eveWall(bedRealMin);
  const sleepEndMin = wrap1440(clock.morningWall(wakeReal));
  return {
    mode:
      // A planned nap already covers its own share.
      deficitMin - napCredit <= rules.shortfallToleranceMin
        ? 'long_night'
        : sleepMin >= rules.shortNightMin
          ? 'medium_night'
          : 'short_night',
    wakeMin: sleepEndMin,
    sleepEndMin,
    earliestBedtimeMin: wrap1440(clock.eveWall(earliestBedRealMin)),
    bedtimeMin: wrap1440(bedAbsMin),
    bedAbsMin,
    bedRealMin,
    earliestBedRealMin,
    earliestContinuousBedRealMin,
    bedLeadBeforeFajrMin: fajrReal - bedRealMin,
    availableNightMin,
    nightSleepMin: sleepMin,
    durationMin,
    sleepMin,
    deficitMin,
    dstShiftMin: clock.dstShift(bedRealMin, wakeReal),
  };
}
