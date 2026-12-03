import { useMemo } from 'react';
import type { DailyRhythmPlan, LifeProfile, MedicationItem, PrayerTimeItem, TravelState } from '../../types/dayrhythm';
import { isMedActiveOn, medDayContextOn, medDoseKeys, skippedDoseKeys } from '../../engines/rhythm/medDayContext';
import { isDayComplete } from '../../hooks/medications/doseMath';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';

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
    const weekdayShortAr: Record<string, string> = {
      Sun: 'ح', Mon: 'ن', Tue: 'ث', Wed: 'ر', Thu: 'خ', Fri: 'ج', Sat: 'س',
    };
    const weekdayNumMap: Record<string, number> = {
      Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6,
    };
    const now = new Date();
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(now.getTime() - (6 - i) * 86_400_000);
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: activeTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      }).formatToParts(d);
      const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
      const mo = parts.find((p) => p.type === 'month')?.value ?? '01';
      const day = parts.find((p) => p.type === 'day')?.value ?? '01';
      const wdEn = new Intl.DateTimeFormat('en-US', { timeZone: activeTimeZone, weekday: 'short' }).format(d);
      return {
        dateIso: `${y}-${mo}-${day}`,
        shortAr: i === 6 ? 'اليوم' : weekdayShortAr[wdEn] ?? '•',
        weekdayNum: weekdayNumMap[wdEn] ?? 0,
        isToday: i === 6,
      };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayCairoIso, activeTimeZone]);

  const lowStockMedications = useMemo(() => {
    return medications
      .filter((m) => typeof m.remainingDoses === 'number' && m.remainingDoses >= 0)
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
  }, [medications]);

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

  const medAdherenceSummary = useMemo(() => {
    const todayCtx = last7CairoDays[last7CairoDays.length - 1].ctx;
    const dueTodayMeds = medications.filter((m) => {
      return isMedActiveOn(m, todayCairoIso, travelState) && skippedDoseKeys(m, todayCtx).length < medDoseKeys(m).length;
    });
    const takenTodayCount = dueTodayMeds.filter((m) => {
      return isDayComplete(m, todayCairoIso, skippedDoseKeys(m, todayCtx));
    }).length;

    let totalSlots = 0;
    let takenSlots = 0;
    let missedPastSlots = 0;
    for (const med of medications) {
      for (const d of last7CairoDays) {
        const skipped = skippedDoseKeys(med, d.ctx);
        if (!isMedActiveOn(med, d.dateIso, travelState) || skipped.length >= medDoseKeys(med).length) continue;
        totalSlots += 1;
        if (isDayComplete(med, d.dateIso, skipped)) takenSlots += 1;
        else if (!d.isToday) missedPastSlots += 1;
      }
    }
    const adherencePct = totalSlots > 0 ? Math.round((takenSlots / totalSlots) * 100) : 0;
    return { dueTodayCount: dueTodayMeds.length, takenTodayCount, missedPastSlots, adherencePct };
  }, [medications, last7CairoDays, todayCairoIso, travelState]);

  return { last7CairoDays, lowStockMedications, medFajrMin, medMaghribMin, medAdherenceSummary };
}
