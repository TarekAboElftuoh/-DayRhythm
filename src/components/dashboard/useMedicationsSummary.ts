import { useMemo } from 'react';
import type { DailyRhythmPlan, LifeProfile, MedicationItem, PrayerTimeItem, TravelState } from '../../types/dayrhythm';
import { isDoseTakenOn, isMedActiveOn, medDayContextOn, medDoseKeys, realCourseEnd, skippedDoseKeys } from '../../engines/rhythm/medDayContext';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { addDaysIso } from '../../engines/schedule/travelPause';
import { isDayComplete } from '../../hooks/medications/doseMath';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';

export interface MedDaySlot {
  dateIso: string;
  isToday: boolean;
  ctx: ReturnType<typeof medDayContextOn>;
}

export interface MedAdherenceSummary {
  dueTodayCount: number;
  takenTodayCount: number;
  todayDueDoses: number;
  todayTakenDoses: number;
  todayAdherencePct: number;
  weekAdherencePct: number;
  missedPastSlots: number;
  adherencePct: number;
}

export function computeMedAdherenceSummary({
  medications,
  last7CairoDays,
  todayCairoIso,
  travelState,
}: {
  medications: MedicationItem[];
  last7CairoDays: MedDaySlot[];
  todayCairoIso: string;
  travelState?: TravelState;
}): MedAdherenceSummary {
  const todayCtx = last7CairoDays[last7CairoDays.length - 1]?.ctx ?? null;
  let dueTodayCount = 0;
  let takenTodayCount = 0;
  let todayDueDoses = 0;
  let todayTakenDoses = 0;

  for (const med of medications) {
    if (!isMedActiveOn(med, todayCairoIso, travelState)) continue;
    const skipped = skippedDoseKeys(med, todayCtx);
    const dueKeys = medDoseKeys(med).filter((k) => !skipped.includes(k));
    if (dueKeys.length === 0) continue;
    dueTodayCount += 1;
    if (isDayComplete(med, todayCairoIso, skipped)) takenTodayCount += 1;
    todayDueDoses += dueKeys.length;
    for (const key of dueKeys) {
      if (isDoseTakenOn(med, todayCairoIso, key)) todayTakenDoses += 1;
    }
  }
  const todayAdherencePct = todayDueDoses > 0 ? Math.round((todayTakenDoses / todayDueDoses) * 100) : 0;

  let totalSlots = 0;
  let takenSlots = 0;
  let missedPastSlots = 0;
  for (const med of medications) {
    const logDates = Object.keys(med.doseLog ?? {}).filter((k) => (med.doseLog?.[k]?.length ?? 0) > 0).sort();
    const earliestLog = logDates[0];
    const windowStart =
      med.createdDate && earliestLog
        ? (med.createdDate > earliestLog ? med.createdDate : earliestLog)
        : (med.createdDate ?? earliestLog);

    for (const d of last7CairoDays) {
      if (windowStart && d.dateIso < windowStart) continue;
      const skipped = skippedDoseKeys(med, d.ctx);
      if (!isMedActiveOn(med, d.dateIso, travelState) || skipped.length >= medDoseKeys(med).length) continue;
      totalSlots += 1;
      if (isDayComplete(med, d.dateIso, skipped)) takenSlots += 1;
      else if (!d.isToday) missedPastSlots += 1;
    }
  }
  const weekAdherencePct = totalSlots > 0 ? Math.round((takenSlots / totalSlots) * 100) : 0;
  return {
    dueTodayCount,
    takenTodayCount,
    todayDueDoses,
    todayTakenDoses,
    todayAdherencePct,
    weekAdherencePct,
    missedPastSlots,
    adherencePct: todayAdherencePct,
  };
}

export function useMedicationsSummary({
  medications,
  prayers,
  dailyRhythmPlan,
  todayCairoIso,
  activeTimeZone,
  lifeProfile,
  travelState,
}: {
  medications: MedicationItem[];
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  todayCairoIso: string;
  activeTimeZone: string;
  lifeProfile: LifeProfile;
  travelState?: TravelState;
}) {
  const last7Days = useMemo(() => {
    const weekdayShortAr = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];
    // From the date itself: stepping back 24 hours repeats or skips a day when the clocks change.
    return Array.from({ length: 7 }, (_, i) => {
      const dateIso = addDaysIso(todayCairoIso, i - 6);
      const weekdayNum = weekdayOfIso(dateIso) ?? 0;
      return { dateIso, shortAr: i === 6 ? 'اليوم' : weekdayShortAr[weekdayNum], weekdayNum, isToday: i === 6 };
    });
  }, [todayCairoIso]);

  const lowStockMedications = useMemo(() => {
    return medications
      .filter((m) => typeof m.remainingDoses === 'number' && m.remainingDoses >= 0)
      // A finished course needs no new box.
      .filter((m) => !realCourseEnd(m) || realCourseEnd(m) >= todayCairoIso)
      .map((m) => {
        const dosesPerScheduledDay = Math.max(1, m.times24 && m.times24.length > 0 ? m.times24.length : 1);
        const daysPerWeek = m.daysOfWeek && m.daysOfWeek.length > 0 ? m.daysOfWeek.length : 7;
        const dailyRate = Math.max(0.14, (dosesPerScheduledDay * daysPerWeek) / 7);
        const alertDays = Math.max(1, Math.min(14, m.refillAlertDays ?? 3));
        const rem = m.remainingDoses ?? 0;
        const daysLeft = rem / dailyRate;
        const defaultPackSize = m.packSize ?? (m.totalDoses && m.totalDoses > 0 ? m.totalDoses : 30);
        return {
          med: m, remainingDoses: rem, dailyRate, daysLeft,
          daysLeftRounded: Math.ceil(daysLeft), alertDays, defaultPackSize, isLow: daysLeft <= alertDays,
        };
      })
      .filter((item) => item.isLow)
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [medications, todayCairoIso]);

  const medFajrMin = prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const medMaghribMin = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;

  // Each day carries its own fasting rules, so a skipped dose is not counted as missed.
  const last7CairoDays = useMemo(() => {
    const specialFastDecisions = loadSpecialFastDecisions();
    return last7Days.map((day) => ({
      ...day,
      ctx: medDayContextOn(day.dateIso, {
        todayIso: todayCairoIso, prayers, plan: dailyRhythmPlan, profile: lifeProfile, timeZone: activeTimeZone, specialFastDecisions,
      }),
    }));
  }, [last7Days, todayCairoIso, prayers, dailyRhythmPlan, lifeProfile, activeTimeZone]);

  const medAdherenceSummary = useMemo(
    () => computeMedAdherenceSummary({ medications, last7CairoDays, todayCairoIso, travelState }),
    [medications, last7CairoDays, todayCairoIso, travelState]
  );

  return { last7CairoDays, lowStockMedications, medFajrMin, medMaghribMin, medAdherenceSummary };
}
