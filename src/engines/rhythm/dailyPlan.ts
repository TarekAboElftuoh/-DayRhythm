import { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h } from '../prayerEngine';
import { computeScientificHydration, durationForward, formatDurationAr, wrap1440 } from './constants';
import { SEASONAL_SLEEP_CONSTANTS, sleepRulesFor, toSeasonalPlan } from './seasonalSleep';
import { buildPlanAnchors, type PlanAnchorsInput } from './sleepSolver/buildDayAnchors';
import { nightTimeline, realSpan } from './sleepSolver/elapsedTime';
import { wakeWallMin } from './sleepSolver/nightWindow';
import { solveSleepDay } from './sleepSolver/solveSleepDay';
import { SLEEP_TIMING } from './sleepSolver/solverTypes';
import { resolveDailyFasting, type DailyFastingOptions } from './dailyFasting';
import { buildDailyHydrationSchedule } from './dailyHydration';
import { buildPrayerBlockedWindows } from '../hydration/prayerAwareScheduler';
import { buildSeasonalSleepGuidance } from './seasonalGuidanceBuilder';
export function computeDailyRhythmPlan(
  profile: LifeProfile,
  prayers: PrayerTimeItem[],
  /** Fasting inputs (see `DailyFastingOptions`), weather heat bonus and optional sleep context. */
  options: DailyFastingOptions & { heatBonusMl?: number } &
    Pick<PlanAnchorsInput, 'yesterdayPrayers' | 'tomorrowPrayers' | 'sunGate' | 'extraBusy' | 'yesterdayExtraBusy' | 'tomorrowExtraBusy'>
): DailyRhythmPlan {
  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? 6 * 60 + 15;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;

  const { isFastingToday, isFastingTomorrow, isRamadanToday, isRamadanTomorrow, fastingReasonAr } =
    resolveDailyFasting(profile, options);

  const hydration = computeScientificHydration(profile, isFastingToday, options.heatBonusMl ?? 0);

  // --- Unified Dynamic Sleep Solver, dual pass ---
  const rules = sleepRulesFor({
    targetSleepMin: profile.sleepTargetMinutes || undefined,
    suhoorLeadMinutes: profile.suhoorLeadMinutes,
    workDayNapPolicy: profile.workDayNapPolicy,
    sunnahNapMin: profile.sunnahNapMin,
    sleepStrategy: profile.sleepStrategy,
  });
  const { yesterday, today, tomorrow } = buildPlanAnchors({
    ...options, profile, prayers, isFastingToday, isFastingTomorrow, isRamadanToday, isRamadanTomorrow,
  });
  const previous = solveSleepDay(yesterday, today, rules, { nextDay: tomorrow });
  // Tonight -> tomorrow morning: bedtime, tomorrow's wake and Suhoor.
  const tonight = solveSleepDay(today, tomorrow, rules, { previousNight: previous.night });
  const solvedSleep = toSeasonalPlan(tonight, isFastingTomorrow, isRamadanTomorrow, rules.targetSleepMin);
  const clock = nightTimeline(today, tomorrow);
  let { bedRealMin } = tonight.night;
  const sleepLatency = rules.sleepLatencyMin ?? SLEEP_TIMING.sleepLatencyMin;

  let bedtimeMin = solvedSleep.bedtimeMin;
  const wakeMin = solvedSleep.wakeTimeMin;
  const suhoorStartMin = isFastingTomorrow ? wakeMin : null;
  const dayStartMin = previous.night.wakeMin;
  const todaySuhoorStartMin = isFastingToday ? dayStartMin : null;
  // Tonight's recovery (lands tomorrow): used by the evening texts, guidance and total.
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

  let eveningStudyTrimMin = 0;
  let conflictWarningAr: string | null = null;
  let autoAdaptationProposalAr: string | null = null;
  let sleepAdviceAr = '';

  const normalWakeMin = wrap1440(tomorrow.fajrMin - SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN);
  const idealNormalBed = wrap1440(normalWakeMin - solvedSleep.targetSleepMin - sleepLatency);
  const restLabelAr = nextPostFajrIsCore ? 'نوم أساسي نهاري' : 'تعويض بعد الفجر';
  const restText = nextPostFajrSleepMin > 0 ? ` + ${restLabelAr} (${nextPostFajrSleepMin} د)` : '';

  if (solvedSleep.mode === 'long_night') {
    if (isFastingTomorrow && suhoorStartMin !== null) {
      const shiftEarlier = durationForward(bedtimeMin, idealNormalBed);
      eveningStudyTrimMin =
        shiftEarlier > 0 && shiftEarlier < 180
          ? shiftEarlier
          : fastingLeadMin - SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN;
      autoAdaptationProposalAr = `ليلة سحور غداً: تقديم النوم الليلي إلى ${formatMinutes12h(bedtimeMin)} وتقليل المذاكرة المسائية تلقائياً بـ ${eveningStudyTrimMin} د حتى تستيقظ للسحور (${formatMinutes12h(suhoorStartMin)}) بـ ${formatDurationAr(solvedSleep.targetSleepMin)} نوم ليلي كامل.`;
      sleepAdviceAr = `نوم ليلي متكامل (${formatDurationAr(solvedSleep.targetSleepMin)}) قبل سحور غداً بـ ${fastingLeadMin} د${nextNapDurationMin > 0 ? '' : ' — بدون قيلولة'}.`;
    } else {
      sleepAdviceAr = `نوم ليلي متكامل (${formatDurationAr(solvedSleep.targetSleepMin)}) يحفظ حضور الفجر والشروق (${formatMinutes12h(sunrise)}) والغروب (${formatMinutes12h(maghrib)}).`;
    }
  } else if (solvedSleep.mode === 'medium_night') {
    eveningStudyTrimMin = Math.min(180, Math.max(45, solvedSleep.deficitMin + 30));
    conflictWarningAr = `الليل الفلكي بين العشاء و${suhoorStartMin !== null ? 'السحور' : 'الفجر'} هو ${formatDurationAr(solvedSleep.availableNightMin)} (أقل من هدف ${formatDurationAr(solvedSleep.targetSleepMin)} بـ ${formatDurationAr(solvedSleep.deficitMin)}). تم تثبيت النوم عند ${formatMinutes12h(bedtimeMin)}${nextNapDurationMin > 0 ? ` مع قيلولة تعويضية (${nextNapDurationMin} د)` : ''}.`;
    autoAdaptationProposalAr = nextNapStartMin !== null
      ? `تمت جدولة قيلولة تعويضية (${formatMinutes12h(nextNapStartMin)} · ${nextNapDurationMin} د) دون المساس بضوء الشروق أو الغروب.`
      : null;
    sleepAdviceAr = `نوم ليلي (${formatDurationAr(solvedSleep.nightSleepMin)})${restText}${nextNapStartMin !== null ? ` + قيلولة (${nextNapDurationMin} د الساعة ${formatMinutes12h(nextNapStartMin)})` : ''}.`;
  } else {
    eveningStudyTrimMin = Math.min(180, Math.max(60, solvedSleep.deficitMin + 30));
    const napText = nextNapDurationMin > 0 ? ` + قيلولة ${nextNapDurationMin} د` : '';
    conflictWarningAr = `الليل القصير (${formatDurationAr(solvedSleep.availableNightMin)})${restText}${napText}.`;
    autoAdaptationProposalAr = `بروتوكول الليل القصير: نوم ليلي (${formatMinutes12h(bedtimeMin)} – ${formatMinutes12h(wakeMin)})${nextPostFajrStartMin !== null && nextPostFajrEndMin !== null ? ` + ${restLabelAr} (${formatMinutes12h(nextPostFajrStartMin)} – ${formatMinutes12h(nextPostFajrEndMin)})` : ''}${napText}.`;
    sleepAdviceAr = `نوم ليلي (${formatDurationAr(solvedSleep.availableNightMin)})${restText}${napText}.`;
  }
  if (tonight.conflictWarningAr) {
    conflictWarningAr = [conflictWarningAr, tonight.conflictWarningAr].filter(Boolean).join(' ');
  }

  // --- Smooth Sleep Debt Recovery (only when Long Night has earlier slack before bedtime) ---
  const sleepDebtMinutes = Math.max(0, Math.min(480, Math.round(profile.sleepDebtMinutes ?? 0)));
  let nightlyRecoveryMin = 0;
  let sleepDebtPlanAr: string | null = null;

  if (sleepDebtMinutes > 0) {
    const desiredRecovery =
      sleepDebtMinutes <= 30
        ? sleepDebtMinutes
        : Math.min(45, Math.max(15, Math.ceil(sleepDebtMinutes / 2 / 15) * 15));
    const availableEarlierSlack = Math.max(0, bedRealMin - tonight.night.earliestContinuousBedRealMin);
    const maxPull = solvedSleep.availableNightMin > 0 && availableEarlierSlack <= 360 ? availableEarlierSlack : 0;
    nightlyRecoveryMin = Math.min(desiredRecovery, maxPull);

    if (nightlyRecoveryMin >= 10) {
      bedRealMin -= nightlyRecoveryMin;
      bedtimeMin = wrap1440(clock.eveWall(bedRealMin));
      eveningStudyTrimMin += nightlyRecoveryMin;
      const remainingAfterTonight = Math.max(0, sleepDebtMinutes - nightlyRecoveryMin);
      sleepDebtPlanAr =
        remainingAfterTonight > 0
          ? `تم تقديم نوم الليلة تلقائياً بـ ${nightlyRecoveryMin} د (إلى ${formatMinutes12h(bedtimeMin)}) لتعويض جزء من العجز، وسيتبقى ${formatDurationAr(remainingAfterTonight)} لليلة التالية.`
          : `تم تقديم نوم الليلة تلقائياً بـ ${nightlyRecoveryMin} د (إلى ${formatMinutes12h(bedtimeMin)}) لتسديد كامل العجز والعودة لتوازنك غداً.`;
    } else {
      nightlyRecoveryMin = 0;
      sleepDebtPlanAr = `موعد النوم بالفعل عند الحد الأبكر (${formatMinutes12h(bedtimeMin)}) — راقب القيلولة التعويضية بعد الظهر.`;
    }
  }

  // Elapsed sleep: a DST night differs from the wall-clock gap.
  const bedAbsMin = clock.eveWall(bedRealMin);
  const nightDurationMin = Math.max(0, realSpan(today, bedAbsMin, tomorrow, wakeWallMin(tomorrow, rules), bedRealMin));
  const coreNightSleepMin = Math.max(0, nightDurationMin - sleepLatency);
  const totalSleepMin = solvedSleep.totalSleepMin + coreNightSleepMin - solvedSleep.nightSleepMin;
  const morningSleep = toSeasonalPlan(
    solveSleepDay(yesterday, today, rules, { nextBedAbs: bedAbsMin, nextDay: tomorrow }), isFastingToday, isRamadanToday, rules.targetSleepMin
  );

  // --- Year-Round Seasonal Sleep Intelligence (Circadian Cycles + Diurnal Sunrise/Sunset Protection) ---
  const maxNightWindowMin = solvedSleep.availableNightMin;
  const seasonalSleep = buildSeasonalSleepGuidance({
    coreNightSleepMin,
    bedtimeMin,
    wakeMin,
    maghrib,
    targetSleepMin: solvedSleep.targetSleepMin,
    availableNightMin: maxNightWindowMin,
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
  const { completedCycles, caffeineCutoffMin, phase: seasonalPhase } = seasonalSleep;

  const prayerBlockedWindows = buildPrayerBlockedWindows(
    prayers,
    profile,
    options.todayWeekday
  );
  const previousIsha = options.yesterdayPrayers && buildPrayerBlockedWindows(
    options.yesterdayPrayers, profile, (options.todayWeekday + 6) % 7,
  ).find((window) => window.prayerId === 'isha');
  const { slots: hydrationSlots, capDeficitCups } = buildDailyHydrationSchedule({
    isFastingToday,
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
    bedtimeMin, bedtimeAbsMin: bedAbsMin, previousBedtimeAbsMin: previous.night.bedAbsMin,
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
    sleepAdviceAr,
    conflictWarningAr,
    autoAdaptationProposalAr,
    seasonalSleep,
    isWorkDayToday,
  };
}
