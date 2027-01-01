import { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { computeScientificHydration, durationForward, wrap1440 } from './constants';
import { sleepRulesFor, toSeasonalPlan } from './seasonalSleep';
import { buildPlanAnchors, type PlanAnchorsInput } from './sleepSolver/buildDayAnchors';
import { nightTimeline, realSpan } from './sleepSolver/elapsedTime';
import { solveSleepDay } from './sleepSolver/solveSleepDay';
import { SLEEP_TIMING } from './sleepSolver/solverTypes';
import { resolveDailyFasting, yesterdayFasting, type DailyFastingOptions } from './dailyFasting';
import { solveLastNight } from './sleepSolver/lastNight';
import { buildDailyHydrationSchedule } from './dailyHydration';
import { buildPrayerBlockedWindows } from '../hydration/prayerAwareScheduler';
import { buildSeasonalSleepGuidance } from './seasonalGuidanceBuilder';
import { activeHabitPause } from './habitPause';
import type { HabitPause } from '../../types/rhythm/waveOne';
import { applySleepDebtRecovery, buildSleepPlanCopy } from './dailySleepNarrative';

export function computeDailyRhythmPlan(
  profile: LifeProfile,
  prayers: PrayerTimeItem[],
  /** Fasting inputs (see `DailyFastingOptions`), weather heat bonus and optional sleep context. */
  options: DailyFastingOptions & { heatBonusMl?: number } &
    Pick<PlanAnchorsInput, 'dayBeforePrayers' | 'dayBeforeExtraBusy' | 'yesterdayPrayers' | 'tomorrowPrayers' | 'sunGate' | 'extraBusy' | 'yesterdayExtraBusy' | 'tomorrowExtraBusy'>
): DailyRhythmPlan & { habitPause?: HabitPause } {
  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? 6 * 60 + 15;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;

  const habitPause = activeHabitPause(profile.habitPause, options.todayIso);
  const { isFastingToday, isFastingTomorrow, isRamadanToday, isRamadanTomorrow, fastingReasonAr, autoFastToday } = resolveDailyFasting(profile, options);
  const effectiveHabitPause =
    options.fastingOverride === 'normal' && habitPause?.kind === 'fasting' ? undefined : habitPause;
  const fastingForHydration = isFastingToday || effectiveHabitPause?.kind === 'fasting';
  const hydration = computeScientificHydration(profile, fastingForHydration, options.heatBonusMl ?? 0);

  const rules = sleepRulesFor({
    targetSleepMin: profile.sleepTargetMinutes || undefined,
    suhoorLeadMinutes: profile.suhoorLeadMinutes,
    wakeLeadMinutes: profile.wakeLeadBeforeFajrMinutes,
    workDayNapPolicy: profile.workDayNapPolicy,
    sunnahNapMin: profile.sunnahNapMin,
    sleepStrategy: profile.sleepStrategy,
  });
  const days = buildPlanAnchors({
    ...options, profile, prayers, isFastingToday, isFastingTomorrow, isRamadanToday, isRamadanTomorrow,
    ...yesterdayFasting(profile, options),
  });
  const { yesterday, today, tomorrow } = days;
  const previous = solveSleepDay(yesterday, today, rules, { nextDay: tomorrow });
  const tonight = solveSleepDay(today, tomorrow, rules, { previousNight: previous.night });
  const solvedSleep = toSeasonalPlan(tonight, isFastingTomorrow, isRamadanTomorrow, rules.targetSleepMin);
  const clock = nightTimeline(today, tomorrow);
  const sleepLatency = rules.sleepLatencyMin ?? SLEEP_TIMING.sleepLatencyMin;

  const wakeMin = solvedSleep.wakeTimeMin;
  const suhoorStartMin = isFastingTomorrow ? wakeMin : null;
  const dayStartMin = previous.night.wakeMin;
  const todaySuhoorStartMin = isFastingToday ? dayStartMin : null;
  const {
    postDhuhrNapStartMin: nextNapStartMin,
    postDhuhrNapDurationMin: nextNapDurationMin,
    postFajrStartMin: nextPostFajrStartMin,
    postFajrEndMin: nextPostFajrEndMin,
    postFajrDurationMin: nextPostFajrDurationMin,
    postFajrSleepMin: nextPostFajrSleepMin = 0,
    postFajrIsCore: nextPostFajrIsCore,
  } = solvedSleep;
  const fastingLeadMin = durationForward(wakeMin, tomorrow.fajrMin);

  const copy = buildSleepPlanCopy({
    solvedSleep,
    tonightConflictWarningAr: tonight.conflictWarningAr,
    tomorrowFajrMin: tomorrow.fajrMin,
    sunrise,
    maghrib,
    sleepLatency,
    isFastingTomorrow,
    suhoorStartMin,
    fastingLeadMin,
    normalWakeLeadMin: rules.normalWakeLeadMin,
  });

  const recovery = applySleepDebtRecovery({
    rawSleepDebtMinutes: profile.sleepDebtMinutes,
    bedRealMin: tonight.night.bedRealMin,
    earliestContinuousBedRealMin: tonight.night.earliestContinuousBedRealMin,
    // A night the solver skipped has nothing to extend.
    availableNightMin: solvedSleep.nightSleepMin > 0 ? solvedSleep.availableNightMin : 0,
    bedtimeMin: solvedSleep.bedtimeMin,
    eveningStudyTrimMin: copy.eveningStudyTrimMin,
    eveWall: (realMin) => clock.eveWall(realMin),
  });
  const { bedRealMin, bedtimeMin, eveningStudyTrimMin, sleepDebtMinutes, nightlyRecoveryMin, sleepDebtPlanAr } = recovery;

  // Elapsed sleep: a DST night differs from the wall-clock gap.
  const bedAbsMin = clock.eveWall(bedRealMin);
  const nightDurationMin = Math.max(0, realSpan(today, bedAbsMin, tomorrow, wakeMin, bedRealMin));
  const coreNightSleepMin = Math.max(0, nightDurationMin - sleepLatency);
  const totalSleepMin = solvedSleep.totalSleepMin + coreNightSleepMin - solvedSleep.nightSleepMin;
  const lastNight = solveLastNight(days, rules, profile.sleepDebtMinutes);
  const morningSleep = toSeasonalPlan(
    solveSleepDay(yesterday, today, rules, { nextBedAbs: bedAbsMin, nextDay: tomorrow, previousNight: lastNight.previousNight }), isFastingToday, isRamadanToday, rules.targetSleepMin
  );

  const seasonalSleep = buildSeasonalSleepGuidance({
    coreNightSleepMin,
    bedtimeMin,
    wakeMin,
    maghrib,
    targetSleepMin: solvedSleep.targetSleepMin,
    availableNightMin: solvedSleep.availableNightMin,
    solvedMode: solvedSleep.mode,
    qailulahStartMin: nextNapStartMin,
    qailulahDurationMin: nextNapDurationMin,
    postFajrStartMin: nextPostFajrStartMin,
    postFajrEndMin: nextPostFajrEndMin,
    postFajrDurationMin: nextPostFajrDurationMin,
    postFajrSleepMin: nextPostFajrSleepMin,
    postFajrIsCore: nextPostFajrIsCore,
    coreFeasible: tonight.coreFeasible,
    coreShortfallMin: tonight.coreShortfallMin,
    conflictWarningAr: tonight.conflictWarningAr,
  });

  const prayerBlockedWindows = buildPrayerBlockedWindows(prayers, profile, options.todayWeekday);
  const previousIsha = options.yesterdayPrayers && buildPrayerBlockedWindows(
    options.yesterdayPrayers, profile, (options.todayWeekday + 6) % 7,
  ).find((window) => window.prayerId === 'isha');
  const { slots: hydrationSlots, capDeficitCups } = buildDailyHydrationSchedule({
    isFastingToday: fastingForHydration,
    activeTargetCups: hydration.activeTargetCups,
    cupSizeMl: hydration.cupMl,
    fajr,
    maghrib,
    bedtimeMin,
    prayerBlockedWindows,
    previousIsha: previousIsha && { window: previousIsha, maghrib: yesterday.maghribMin },
    wakeMin: dayStartMin,
    postFajrEndMin: morningSleep.postFajrEndMin,
    sleepWindows: [
      [morningSleep.postFajrStartMin, morningSleep.postFajrDurationMin],
      [morningSleep.postDhuhrNapStartMin, morningSleep.postDhuhrNapDurationMin],
    ].flatMap(([start, duration]) =>
      start !== null && duration ? [{ startMin: start, endMin: wrap1440(start + duration - 1) }] : []
    ),
  });

  const isWorkDayToday = profile.workEnabled && profile.workDays.includes(options.todayWeekday);

  return {
    weekday: options.todayWeekday,
    isFastingToday,
    isFastingTomorrow,
    isRamadan: isRamadanToday,
    fastingReasonAr,
    autoFastToday,
    ...(effectiveHabitPause ? { habitPause: effectiveHabitPause } : {}),
    ...(options.fastingOverride === 'normal' && options.todayIso ? { fastingPauseLiftedIso: options.todayIso } : {}),
    heatBonusMl: hydration.appliedHeatBonusMl,
    normalTargetMl: hydration.normalTargetMl,
    fastingMinTargetMl: hydration.fastingMinTargetMl,
    activeTargetMl: capDeficitCups ? hydrationSlots.length * hydration.cupMl : hydration.activeTargetMl,
    normalTargetCups: hydration.normalTargetCups,
    fastingTargetCups: hydration.fastingTargetCups,
    activeTargetCups: hydrationSlots.length,
    cupSizeMl: hydration.cupMl,
    hydrationSlots,
    ...(capDeficitCups ? { hydrationCapDeficitCups: capDeficitCups } : {}),
    ...(fastingForHydration && hydrationSlots.length * hydration.cupMl < 1400 ? { hydrationBelowFastingFloor: true } : {}),
    bedtimeMin, bedtimeAbsMin: bedAbsMin, previousBedtimeAbsMin: lastNight.bedAbsMin,
    tomorrowPrayers: options.tomorrowPrayers,
    wakeMin,
    dayStartMin,
    sunriseMin: sunrise,
    maghribMin: maghrib,
    suhoorStartMin,
    todaySuhoorStartMin,
    coreNightSleepMin,
    nightDurationMin,
    coreFeasible: tonight.coreFeasible,
    coreShortfallMin: tonight.coreShortfallMin,
    sleepMode: solvedSleep.mode,
    postFajrStartMin: morningSleep.postFajrStartMin,
    postFajrEndMin: morningSleep.postFajrEndMin,
    postFajrDurationMin: morningSleep.postFajrDurationMin,
    postFajrSleepMin: morningSleep.postFajrSleepMin,
    postFajrIsCore: morningSleep.postFajrIsCore,
    qailulahStartMin: morningSleep.postDhuhrNapStartMin,
    qailulahDurationMin: morningSleep.postDhuhrNapDurationMin,
    qailulahSleepMin: morningSleep.postDhuhrNapSleepMin,
    totalSleepMin,
    eveningStudyTrimMin,
    sleepDebtMinutes,
    nightlyRecoveryMin,
    sleepDebtPlanAr,
    sleepAdviceAr: copy.sleepAdviceAr,
    conflictWarningAr: copy.conflictWarningAr,
    autoAdaptationProposalAr: copy.autoAdaptationProposalAr,
    seasonalSleep,
    isWorkDayToday,
  };
}
