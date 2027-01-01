import type { MedicationItem, TravelState } from '../../types/dayrhythm';
import { formatMinutes12h, formatTime24To12h } from '../prayer/formatting';
import { weekdayOfIso } from '../prayer/prayerWindows';
import { addDaysIso } from '../schedule/travelPause';
import { DOSE_OVERDUE_MIN, isDoseInDueWindow } from './doseDueWindow';
import { doseAxisMin, doseDateAt } from './lateDose';
import { ARABIC_WEEKDAYS } from './constants';
import { isDoseTakenOn, isMedActiveOn, medDoseKeys, NO_TIME_DOSE_KEY, preCreationDoseKeys } from './medDayContext';
import {
  computeMedicationDaysLeft,
  resolveMedicationDosesForDay,
  type ResolveMedicationDosesOptions,
  type ResolvedMedicationDaySchedule,
} from './medicationSchedule';

export interface NextMedicationDose {
  id: string;
  name: string;
  doseTime24?: string;
  /** Set when the dose belongs to last night, not today. */
  dateIso?: string;
  timeLabel?: string;
  isFastingMoved: boolean;
}

export function selectNextDoses(
  medications: readonly MedicationItem[],
  medDay: ResolveMedicationDosesOptions & { dateIso: string },
  nowTickMin: number,
  travelState?: TravelState
): NextMedicationDose[] {
  const candidates: Array<{ sortMin: number; dose: NextMedicationDose }> = [];
  const untimed: NextMedicationDose[] = [];
  const yesterdayIso = addDaysIso(medDay.dateIso, -1);
  for (const med of medications) {
    const activeToday = isMedActiveOn(med, medDay.dateIso, travelState);
    const activeYesterday = nowTickMin < DOSE_OVERDUE_MIN && isMedActiveOn(med, yesterdayIso, travelState);
    if (!activeToday && !activeYesterday) continue;
    const keys = medDoseKeys(med);
    if (keys.every((key) => !key || key === NO_TIME_DOSE_KEY)) {
      if (activeToday && !isDoseTakenOn(med, medDay.dateIso)) {
        untimed.push({ id: med.id, name: med.name, timeLabel: '', isFastingMoved: false });
      }
      continue;
    }
    const seenLate = new Set<string>();
    if (activeToday) {
      const resolved = resolveMedicationDosesForDay(med, medDay);
      for (const dose of resolved.doses) {
        const dateIso = doseDateAt(med, dose, medDay.dateIso, nowTickMin, travelState);
        const ringMin = dateIso === medDay.dateIso ? doseAxisMin(dose) : dose.lastNightMin;
        if (ringMin === undefined || !isDoseInDueWindow(ringMin, nowTickMin)) continue;
        if (isDoseTakenOn(med, dateIso, dose.originalTime24) || med.skippedDoseLog?.[dateIso]?.includes(dose.originalTime24)) continue;
        if (dateIso === yesterdayIso) seenLate.add(dose.originalTime24);
        candidates.push({
          sortMin: ringMin,
          dose: {
            id: med.id,
            name: med.name,
            doseTime24: dose.originalTime24,
            ...(dateIso !== medDay.dateIso ? { dateIso } : {}),
            timeLabel: formatMinutes12h(ringMin % 1440, 'ar'),
            isFastingMoved: dose.wasShifted,
          },
        });
      }
    }
    // Preserve last night's untaken late dose (e.g. 23:30) right after midnight.
    if (activeYesterday) {
      const yResolved = resolveMedicationDosesForDay(med, { ...medDay, dateIso: yesterdayIso });
      for (const dose of yResolved.doses) {
        if (dose.nextDay || seenLate.has(dose.originalTime24)) continue;
        const ringMin = dose.effectiveMin - 1440;
        if (!isDoseInDueWindow(ringMin, nowTickMin)) continue;
        if (isDoseTakenOn(med, yesterdayIso, dose.originalTime24) || med.skippedDoseLog?.[yesterdayIso]?.includes(dose.originalTime24)) continue;
        candidates.push({
          sortMin: ringMin,
          dose: {
            id: med.id,
            name: med.name,
            doseTime24: dose.originalTime24,
            dateIso: yesterdayIso,
            timeLabel: formatMinutes12h(dose.effectiveMin, 'ar'),
            isFastingMoved: dose.wasShifted,
          },
        });
      }
    }
  }

  candidates.sort((a, b) => a.sortMin - b.sortMin);
  const [next] = candidates;
  if (!next) return untimed;
  const nextTimed = candidates
    .filter(({ sortMin }) => sortMin === next.sortMin)
    .map(({ dose }) => dose);
  return [...nextTimed, ...untimed];
}

export interface MedicationStockGauge {
  remaining: number;
  total: number;
  ratio: number;
  tone: 'aqua' | 'amber' | 'rose' | 'untracked';
  isLow: boolean;
}

export function stockGauge(med: MedicationItem): MedicationStockGauge {
  const remaining = med.remainingDoses ?? -1;
  if (remaining < 0) return { remaining: -1, total: -1, ratio: 0, tone: 'untracked', isLow: false };

  const total = med.totalDoses && med.totalDoses > 0 ? med.totalDoses : med.packSize || remaining;
  const ratio = total > 0 ? Math.min(1, remaining / total) : 0;
  const daysLeft = computeMedicationDaysLeft(remaining, medDoseKeys(med).length, med.daysOfWeek);
  const alertDays = Math.max(1, Math.min(14, med.refillAlertDays ?? 3));
  const isLow = daysLeft <= alertDays;
  return { remaining, total, ratio, tone: remaining === 0 ? 'rose' : isLow ? 'amber' : 'aqua', isLow };
}

export interface MedicationWeekCell {
  dateIso: string;
  label: string;
  status: 'taken' | 'rest' | 'pending' | 'missed';
}

const WEEKDAY_INITIALS = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

export function weekCells(med: MedicationItem, todayIso: string): MedicationWeekCell[] {
  return Array.from({ length: 7 }, (_, i): MedicationWeekCell => {
    const dateIso = addDaysIso(todayIso, i - 6);
    const isToday = i === 6;
    const label = isToday ? 'اليوم' : WEEKDAY_INITIALS[weekdayOfIso(dateIso) ?? 0];
    let status: MedicationWeekCell['status'] = isToday ? 'pending' : 'missed';
    const preCreated = preCreationDoseKeys(med, dateIso);
    if (isDoseTakenOn(med, dateIso)) status = 'taken';
    else if (!isMedActiveOn(med, dateIso) || preCreated.length >= medDoseKeys(med).length) status = 'rest';
    return { dateIso, label, status };
  });
}

export function rowSubtitle(
  med: MedicationItem,
  dayDoses: Pick<ResolvedMedicationDaySchedule, 'doses' | 'skippedCount'> & Partial<Pick<ResolvedMedicationDaySchedule, 'fastingSkippedCount'>>
): string {
  const doseCount = med.times24?.length || (med.time24 ? 1 : 0);
  const dose = doseCount === 1 ? dayDoses.doses[0] : undefined;
  let timing = '';
  if (dose) timing = formatTime24To12h(dose.effectiveTime24, 'ar');
  else if (doseCount > 1) timing = `${doseCount} جرعات`;
  else if (doseCount === 1 && dayDoses.skippedCount > 0) {
    timing = (dayDoses.fastingSkippedCount ?? dayDoses.skippedCount) > 0 ? 'متخطى (صيام)' : 'متخطى';
  }
  const days = med.daysOfWeek
    ?.map((id) => ARABIC_WEEKDAYS.find((day) => day.id === id)?.shortAr)
    .filter(Boolean)
    .join('، ');
  return [timing, dose?.wasShifted ? 'صيام' : '', days].filter(Boolean).join(' · ');
}

export function estimateCourseEnd(
  remaining: string,
  plannedDoses: number,
  days: number[],
  todayIso: string
): string {
  const n = Math.round(Number(remaining));
  if (!remaining.trim() || !Number.isFinite(n) || n <= 0 || !todayIso) return '';
  const left = Math.max(
    1,
    Math.ceil(computeMedicationDaysLeft(n, Math.max(1, plannedDoses), days.length > 0 ? days : undefined))
  );
  const end = new Date(`${todayIso}T00:00:00Z`);
  end.setUTCDate(end.getUTCDate() + left - 1);
  return end.toISOString().slice(0, 10);
}
