/** Last night, solved again exactly as its own evening solved it: continuity from the night before, then debt. */
import { applySleepDebtRecovery } from '../dailySleepNarrative';
import { nightTimeline } from './elapsedTime';
import { solveSleepDay } from './solveSleepDay';
import type { DayAnchors, SleepRules } from './solverTypes';

export function solveLastNight(
  days: { dayBefore: DayAnchors; yesterday: DayAnchors; today: DayAnchors; tomorrow: DayAnchors },
  rules: SleepRules,
  sleepDebtMinutes: number | undefined,
) {
  const previousNight = solveSleepDay(days.dayBefore, days.yesterday, rules, { nextDay: days.today }).night;
  const { night } = solveSleepDay(days.yesterday, days.today, rules, { previousNight, nextDay: days.tomorrow });
  const clock = nightTimeline(days.yesterday, days.today);
  const { bedRealMin } = applySleepDebtRecovery({
    rawSleepDebtMinutes: sleepDebtMinutes,
    bedRealMin: night.bedRealMin,
    earliestContinuousBedRealMin: night.earliestContinuousBedRealMin,
    availableNightMin: night.sleepMin > 0 ? night.availableNightMin : 0,
    bedtimeMin: night.bedtimeMin,
    eveningStudyTrimMin: 0,
    eveWall: clock.eveWall,
  });
  return { previousNight, bedAbsMin: clock.eveWall(bedRealMin) };
}
