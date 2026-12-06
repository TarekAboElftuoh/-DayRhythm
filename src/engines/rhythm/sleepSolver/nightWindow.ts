import { wrap1440 } from '../constants';
import { nightTimeline } from './elapsedTime';
import type { DayAnchors, NightPlan, SleepRules } from './solverTypes';

/** Night from `eve`'s Isha to `morning`'s Fajr, measured in real elapsed minutes. */
export function solveNight(eve: DayAnchors, morning: DayAnchors, rules: SleepRules): NightPlan {
  const clock = nightTimeline(eve, morning);
  const lead = morning.isFasting ? rules.fastingWakeLeadMin : rules.normalWakeLeadMin;
  const wakeReal = clock.morningReal(morning.fajrMin - lead);
  const delay = morning.isRamadan ? rules.taraweehBedMin : rules.bedAfterIshaMin;
  const earliestWall = Math.max(
    eve.ishaMin + delay,
    eve.ishaEndMin + rules.gapMin,
    ...eve.eventBusy.map(([, end]) => end + rules.gapMin)
  );
  const earliestBedRealMin = clock.eveReal(earliestWall);
  const availableNightMin = Math.max(0, wakeReal - earliestBedRealMin);
  const nightSleepMin = Math.min(availableNightMin, rules.targetSleepMin);
  const deficitMin = rules.targetSleepMin - nightSleepMin;
  const bedRealMin = wakeReal - nightSleepMin;
  const bedAbsMin = clock.eveWall(bedRealMin);
  const sleepEndMin = wrap1440(clock.morningWall(wakeReal));
  return {
    mode:
      deficitMin <= rules.shortfallToleranceMin
        ? 'long_night'
        : availableNightMin >= rules.shortNightMin
          ? 'medium_night'
          : 'short_night',
    wakeMin: sleepEndMin,
    sleepEndMin,
    earliestBedtimeMin: wrap1440(clock.eveWall(earliestBedRealMin)),
    bedtimeMin: wrap1440(bedAbsMin),
    bedAbsMin,
    bedRealMin,
    earliestBedRealMin,
    availableNightMin,
    nightSleepMin,
    deficitMin,
    dstShiftMin: clock.dstShift(bedRealMin, wakeReal),
  };
}
