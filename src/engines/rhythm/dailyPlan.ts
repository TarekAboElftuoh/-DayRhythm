import { DailyRhythmPlan, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes12h, getSpecialFastDay } from '../prayerEngine';
import { computeScientificHydration, durationForward, formatDurationAr, wrap1440 } from './constants';
import { computeSeasonalSleepPlan, isFastingDay, SEASONAL_SLEEP_CONSTANTS } from './seasonalSleep';
import { buildDailyHydrationSlots } from './dailyHydration';
import { buildPrayerBlockedWindows } from '../hydration/prayerAwareScheduler';
import { buildSeasonalSleepGuidance } from './seasonalGuidanceBuilder';
export function computeDailyRhythmPlan(
  profile: LifeProfile,
  prayers: PrayerTimeItem[],
  options: {
    todayWeekday: number; // 0=Sun..6=Sat
    tomorrowWeekday: number;
    todayIso?: string;
    tomorrowIso?: string;
    timeZone?: string;
    fastingOverride?: 'auto' | 'fasting' | 'normal';
    heatBonusMl?: number;
    /** Arabic name of a special fast today/tomorrow (Ramadan / White Days / Arafah / Ashura), if any. */
    specialFastTodayAr?: string | null;
    specialFastTomorrowAr?: string | null;
    isWhiteDayToday?: boolean;
    isWhiteDayTomorrow?: boolean;
    isRamadanToday?: boolean;
    isRamadanTomorrow?: boolean;
  }
): DailyRhythmPlan {
  const fajr = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const sunrise = prayers.find((p) => p.id === 'sunrise')?.adhanMinutes ?? 6 * 60 + 15;
  const dhuhr = prayers.find((p) => p.id === 'dhuhr')?.adhanMinutes ?? 12 * 60;
  const asr = prayers.find((p) => p.id === 'asr')?.adhanMinutes ?? 15 * 60;
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;
  const redSun = prayers.find((p) => p.id === 'maghrib')?.redSunMinutes ?? null;
  const safeRedSun = redSun ?? (maghrib - 35);
  const isha = prayers.find((p) => p.id === 'isha')?.adhanMinutes ?? 19 * 60;

  const tz = options.timeZone ?? profile.currentTimeZone;
  const whiteDaysEnabled = false; // White Days: permanently off (no auto-activation, no prompt)
  const ramadanNameOnly = (iso?: string) => {
    const d = iso ? getSpecialFastDay(iso, tz) : null;
    return d?.id === 'ramadan' ? d.nameAr : null;
  };

  const rawSpecialToday =
    options.specialFastTodayAr !== undefined ? options.specialFastTodayAr : ramadanNameOnly(options.todayIso);
  const rawSpecialTomorrow =
    options.specialFastTomorrowAr !== undefined ? options.specialFastTomorrowAr : ramadanNameOnly(options.tomorrowIso);

  const resolvedSpecialToday =
    !whiteDaysEnabled && rawSpecialToday === 'الأيام البيض' ? null : rawSpecialToday;
  const resolvedSpecialTomorrow =
    !whiteDaysEnabled && rawSpecialTomorrow === 'الأيام البيض' ? null : rawSpecialTomorrow;

  const isRamadanToday = Boolean(
    options.isRamadanToday ??
      (resolvedSpecialToday === 'شهر رمضان' ||
        (options.todayIso ? getSpecialFastDay(options.todayIso, tz)?.id === 'ramadan' : false))
  );
  const isRamadanTomorrow = Boolean(
    options.isRamadanTomorrow ??
      (resolvedSpecialTomorrow === 'شهر رمضان' ||
        (options.tomorrowIso ? getSpecialFastDay(options.tomorrowIso, tz)?.id === 'ramadan' : false))
  );

  const autoFastToday = isFastingDay({
    weekday: options.todayWeekday,
    fastingDays: profile.fastingDays,
    dateIso: options.todayIso,
    timeZone: tz,
    specialFastAr: resolvedSpecialToday,
    isWhiteDay: options.isWhiteDayToday,
    isRamadan: isRamadanToday,
    whiteDaysEnabled,
  });
  const isFastingToday = isFastingDay({
    weekday: options.todayWeekday,
    fastingDays: profile.fastingDays,
    dateIso: options.todayIso,
    timeZone: tz,
    fastingOverride: options.fastingOverride,
    specialFastAr: resolvedSpecialToday,
    isWhiteDay: options.isWhiteDayToday,
    isRamadan: isRamadanToday,
    whiteDaysEnabled,
  });

  const isFastingTomorrow = isFastingDay({
    weekday: options.tomorrowWeekday,
    fastingDays: profile.fastingDays,
    dateIso: options.tomorrowIso,
    timeZone: tz,
    specialFastAr: resolvedSpecialTomorrow,
    isWhiteDay: options.isWhiteDayTomorrow,
    isRamadan: isRamadanTomorrow,
    whiteDaysEnabled,
  });

  const dayNameMap: Record<number, string> = {
    0: 'الأحد',
    1: 'الإثنين',
    2: 'الثلاثاء',
    3: 'الأربعاء',
    4: 'الخميس',
    5: 'الجمعة',
    6: 'السبت',
  };

  const fastingReasonAr = isFastingToday
    ? options.fastingOverride === 'fasting' && !autoFastToday
      ? 'صيام إضافي مفعّل لليوم'
      : isRamadanToday
        ? 'صيام شهر رمضان'
        : options.isWhiteDayToday && whiteDaysEnabled
          ? 'صيام الأيام البيض'
          : resolvedSpecialToday
            ? `صيام ${resolvedSpecialToday}`
            : `صيام تلقائي (${dayNameMap[options.todayWeekday] ?? 'اليوم'})`
    : options.fastingOverride === 'normal' && autoFastToday
      ? 'إفطار مستثنى لليوم'
      : 'يوم عادي';

  const appliedHeatBonusMl = Math.max(0, Math.round(options.heatBonusMl ?? 0));
  const hydration = computeScientificHydration(profile, isFastingToday, appliedHeatBonusMl);

  // --- Unified Dynamic Sleep Solver, dual pass (today's prayer times stand in for both nights) ---
  const solveNight = (isFasting: boolean, isRamadan: boolean) =>
    computeSeasonalSleepPlan({
      fajrMin: fajr,
      sunriseMin: sunrise,
      dhuhrMin: dhuhr,
      asrMin: asr,
      maghribMin: maghrib,
      ishaMin: isha,
      isFasting,
      isRamadan,
      targetSleepMin: profile.sleepTargetMinutes || SEASONAL_SLEEP_CONSTANTS.DEFAULT_TARGET_SLEEP_MIN,
      suhoorLeadMinutes: profile.suhoorLeadMinutes,
    });
  // Last night -> this morning: today's wake, Suhoor, post-Fajr sleep and midday nap.
  const morningSleep = solveNight(isFastingToday, isRamadanToday);
  // Tonight -> tomorrow morning: bedtime, tomorrow's wake and Suhoor.
  const solvedSleep = solveNight(isFastingTomorrow, isRamadanTomorrow);

  let bedtimeMin = solvedSleep.bedtimeMin;
  const wakeMin = solvedSleep.wakeTimeMin;
  const suhoorStartMin = isFastingTomorrow ? wakeMin : null;
  const dayStartMin = morningSleep.wakeTimeMin;
  const todaySuhoorStartMin = isFastingToday ? dayStartMin : null;
  // Tonight's recovery (lands tomorrow): used by the evening texts, guidance and total.
  const {
    postDhuhrNapStartMin: nextNapStartMin,
    postDhuhrNapDurationMin: nextNapDurationMin,
    postFajrStartMin: nextPostFajrStartMin,
    postFajrEndMin: nextPostFajrEndMin,
    postFajrDurationMin: nextPostFajrDurationMin,
  } = solvedSleep;
  const fastingLeadMin = durationForward(wakeMin, fajr);

  let eveningStudyTrimMin = 0;
  let conflictWarningAr: string | null = null;
  let autoAdaptationProposalAr: string | null = null;
  let sleepAdviceAr = '';

  const normalWakeMin = wrap1440(fajr - SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN);
  const idealNormalBed = wrap1440(normalWakeMin - solvedSleep.targetSleepMin);

  if (solvedSleep.mode === 'long_night') {
    if (isFastingTomorrow && suhoorStartMin !== null) {
      const shiftEarlier = durationForward(bedtimeMin, idealNormalBed);
      eveningStudyTrimMin =
        shiftEarlier > 0 && shiftEarlier < 180
          ? shiftEarlier
          : fastingLeadMin - SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN;
      autoAdaptationProposalAr = `ليلة سحور غداً: تقديم النوم الليلي إلى ${formatMinutes12h(bedtimeMin)} وتقليل المذاكرة المسائية تلقائياً بـ ${eveningStudyTrimMin} د حتى تستيقظ للسحور (${formatMinutes12h(suhoorStartMin)}) بـ ${formatDurationAr(solvedSleep.targetSleepMin)} نوم ليلي كامل.`;
      sleepAdviceAr = `نوم ليلي متكامل (${formatDurationAr(solvedSleep.targetSleepMin)}) قبل سحور غداً بـ ${fastingLeadMin} د — بدون قيلولة.`;
    } else {
      sleepAdviceAr = `نوم ليلي متكامل (${formatDurationAr(solvedSleep.targetSleepMin)}) يحفظ حضور الفجر والشروق (${formatMinutes12h(sunrise)}) والغروب (${formatMinutes12h(maghrib)}).`;
    }
  } else if (solvedSleep.mode === 'medium_night') {
    eveningStudyTrimMin = Math.min(180, Math.max(45, solvedSleep.deficitMin + 30));
    conflictWarningAr = `الليل الفلكي بين العشاء و${suhoorStartMin !== null ? 'السحور' : 'الفجر'} هو ${formatDurationAr(solvedSleep.availableNightMin)} (أقل من هدف ${formatDurationAr(solvedSleep.targetSleepMin)} بـ ${formatDurationAr(solvedSleep.deficitMin)}). تم تثبيت النوم عند ${formatMinutes12h(bedtimeMin)} مع قيلولة تعويضية بعد الظهر (${nextNapDurationMin} د).`;
    autoAdaptationProposalAr = `تمت جدولة قيلولة تعويضية بعد الظهر (${formatMinutes12h(nextNapStartMin!)} · ${nextNapDurationMin} د) دون المساس بضوء الشروق أو الغروب.`;
    sleepAdviceAr = `نوم ليلي (${formatDurationAr(solvedSleep.availableNightMin)}) + قيلولة بعد الظهر (${nextNapDurationMin} د الساعة ${formatMinutes12h(nextNapStartMin!)}).`;
  } else {
    eveningStudyTrimMin = Math.min(180, Math.max(60, solvedSleep.deficitMin + 30));
    conflictWarningAr = `الليل القصير (${formatDurationAr(solvedSleep.availableNightMin)}) — تم تفعيل تعويض بعد الفجر${nextPostFajrDurationMin > 0 ? ` (${nextPostFajrDurationMin} د حتى الشروق)` : ''} + قيلولة بعد الظهر (${nextNapDurationMin} د).`;
    autoAdaptationProposalAr = `بروتوكول الليل القصير: نوم ليلي (${formatMinutes12h(bedtimeMin)} – ${formatMinutes12h(wakeMin)})${nextPostFajrStartMin !== null ? ` + تعويض بعد الفجر (${formatMinutes12h(nextPostFajrStartMin)} – ${formatMinutes12h(nextPostFajrEndMin!)})` : ''} + قيلولة ${nextNapDurationMin} د بعد الظهر.`;
    sleepAdviceAr = `نوم ليلي (${formatDurationAr(solvedSleep.availableNightMin)})${nextPostFajrDurationMin > 0 ? ` + تعويض الفجر (${nextPostFajrDurationMin} د)` : ''} + قيلولة ${nextNapDurationMin} د بعد الظهر.`;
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
    const availableEarlierSlack = durationForward(solvedSleep.earliestBedtimeMin, bedtimeMin);
    const maxPull = solvedSleep.availableNightMin > 0 && availableEarlierSlack <= 360 ? availableEarlierSlack : 0;
    nightlyRecoveryMin = Math.min(desiredRecovery, maxPull);

    if (nightlyRecoveryMin >= 10) {
      bedtimeMin = wrap1440(bedtimeMin - nightlyRecoveryMin);
      eveningStudyTrimMin += nightlyRecoveryMin;
      const remainingAfterTonight = Math.max(0, sleepDebtMinutes - nightlyRecoveryMin);
      sleepDebtPlanAr =
        remainingAfterTonight > 0
          ? `تم تقديم نوم الليلة تلقائياً بـ ${nightlyRecoveryMin} د (إلى ${formatMinutes12h(bedtimeMin)}) لتعويض جزء من العجز، وسيتبقى ${formatDurationAr(remainingAfterTonight)} لليلة التالية.`
          : `تم تقديم نوم الليلة تلقائياً بـ ${nightlyRecoveryMin} د (إلى ${formatMinutes12h(bedtimeMin)}) لتسديد كامل العجز والعودة لتوازنك غداً.`;
    } else {
      sleepDebtPlanAr = `موعد النوم بالفعل عند الحد الأبكر (${formatMinutes12h(bedtimeMin)}) — راقب القيلولة التعويضية بعد الظهر.`;
    }
  }

  const coreNightSleepMin = Math.max(0, durationForward(bedtimeMin, wakeMin));
  const totalSleepMin = coreNightSleepMin + nextPostFajrDurationMin + nextNapDurationMin;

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
  });
  const { completedCycles, caffeineCutoffMin, phase: seasonalPhase } = seasonalSleep;

  const prayerBlockedWindows = buildPrayerBlockedWindows(
    prayers,
    profile,
    options.todayWeekday
  );
  const hydrationSlots = buildDailyHydrationSlots({
    isFastingToday,
    activeTargetCups: hydration.activeTargetCups,
    fajr,
    maghrib,
    bedtimeMin,
    prayerBlockedWindows,
    suhoorLeadMin: durationForward(dayStartMin, fajr),
  });

  const isWorkDayToday = profile.workEnabled && profile.workDays.includes(options.todayWeekday);

  return {
    weekday: options.todayWeekday,
    isFastingToday,
    isFastingTomorrow,
    isRamadan: isRamadanToday,
    fastingReasonAr,
    heatBonusMl: appliedHeatBonusMl,
    normalTargetMl: hydration.normalTargetMl,
    fastingMinTargetMl: hydration.fastingMinTargetMl,
    activeTargetMl: hydration.activeTargetMl,
    normalTargetCups: hydration.normalTargetCups,
    fastingTargetCups: hydration.fastingTargetCups,
    activeTargetCups: hydration.activeTargetCups,
    cupSizeMl: hydration.cupMl,
    hydrationSlots,
    bedtimeMin,
    wakeMin,
    dayStartMin,
    sunriseMin: sunrise,
    maghribMin: maghrib,
    suhoorStartMin,
    todaySuhoorStartMin,
    coreNightSleepMin,
    sleepMode: solvedSleep.mode,
    postFajrStartMin: morningSleep.postFajrStartMin,
    postFajrEndMin: morningSleep.postFajrEndMin,
    postFajrDurationMin: morningSleep.postFajrDurationMin,
    qailulahStartMin: morningSleep.postDhuhrNapStartMin,
    qailulahDurationMin: morningSleep.postDhuhrNapDurationMin,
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
