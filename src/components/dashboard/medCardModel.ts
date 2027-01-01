import { formatTime24To12h } from '../../engines/prayerEngine';
import {
  isMedActiveOn, medDoseKeys, NO_TIME_DOSE_KEY, skippedDoseKeys, isDoseTakenOn, type MedDayContext,
} from '../../engines/rhythm/medDayContext';
import { doseAxisMin, doseDateAt } from '../../engines/rhythm/lateDose';
import { rowSubtitle, stockGauge } from '../../engines/rhythm/medCardSelectors';
import {
  computeMedicationDaysLeft, resolveMedicationDosesForDay, type ResolveMedicationDosesOptions,
} from '../../engines/rhythm/medicationSchedule';
import {
  computeEarliestSafeDoseAtMs, computeRefillAlertState, listDoseLedgerEntries,
} from '../../engines/rhythm/medicationSafety';
import { isDayComplete } from '../../hooks/medications/doseMath';
import type { MedicationItem, TravelState } from '../../types/dayrhythm';
import type { DoseChip } from '../medications/card/DoseChipsToday';
import type { MedBadgeState } from '../medications/card/MedBadge';
import type { MedRowStock } from '../medications/card/MedRowDetail';
import type { MedSafetyViewModel } from '../medications/card/MedSafetyDetails';
import type { WeekCell } from '../medications/card/WeekStrip';

export interface MedDay {
  dateIso: string;
  shortAr: string;
  isToday: boolean;
  ctx?: MedDayContext;
}

export interface MedRowModel {
  subtitle: string;
  badgeState: MedBadgeState;
  takenToday: boolean;
  todayDoses: DoseChip[];
  weekCells: WeekCell[];
  stock: MedRowStock | null;
  safety: MedSafetyViewModel;
}

export interface MedRowModelInput {
  med: MedicationItem;
  days: ReadonlyArray<MedDay>;
  fallbackCtx: ResolveMedicationDosesOptions;
  nowMin: number;
  travelState?: TravelState;
  timeZone?: string;
}

/** Map one medication to the props the 64px MedRow needs. Fasting-aware (skipped doses are not "missed"). */
export function buildMedRowModel({ med, days, fallbackCtx, nowMin, travelState, timeZone }: MedRowModelInput): MedRowModel {
  const today = days[days.length - 1];
  const ctx = today?.ctx ?? fallbackCtx;
  const todayIso = today?.dateIso ?? '';
  const resolved = resolveMedicationDosesForDay(med, ctx);
  const keys = medDoseKeys(med);
  const active = isMedActiveOn(med, todayIso, travelState);
  const skipped = skippedDoseKeys(med, ctx);
  const dayDone = isDayComplete(med, todayIso, skipped);
  let lastNight = false;
  const allSkipped = keys.length > 0 && skipped.length >= keys.length;

  const todayDoses: DoseChip[] = (active ? keys : []).map((key) => {
    const dose = resolved.doses.find((d) => d.originalTime24 === key);
    const dateIso = dose ? doseDateAt(med, dose, todayIso, nowMin, travelState) : todayIso;
    lastNight ||= dateIso !== todayIso;
    return {
      id: key,
      timeLabel: key === NO_TIME_DOSE_KEY ? 'دون وقت محدد' : formatTime24To12h(dose?.effectiveTime24 ?? key, 'ar'),
      originalLabel: dose?.collides ? formatTime24To12h(key, 'ar') : undefined,
      taken: isDoseTakenOn(med, dateIso, key),
      skipped: dateIso === todayIso ? skipped.includes(key) : Boolean(med.skippedDoseLog?.[dateIso]?.includes(key)),
    };
  });

  // After midnight a late bedtime dose shows last night's state, so the row follows its chips.
  const takenToday = lastNight ? todayDoses.some((d) => d.taken) && todayDoses.every((d) => d.taken || d.skipped) : dayDone;

  const weekCells: WeekCell[] = days.map((day) => {
    const daySkipped = skippedDoseKeys(med, day.ctx);
    const hasManualSkip = (med.skippedDoseLog?.[day.dateIso] ?? []).some((k) => keys.includes(k));
    const activeDay = isMedActiveOn(med, day.dateIso, travelState);
    const allDaySkipped = activeDay && daySkipped.length >= keys.length;
    const state: WeekCell['state'] = isDayComplete(med, day.dateIso, daySkipped)
      ? 'taken'
      : allDaySkipped && hasManualSkip
        ? 'skipped'
        : !activeDay || allDaySkipped ? 'off' : day.isToday ? 'pending' : 'missed';
    return { dateIso: day.dateIso, dayLabel: day.shortAr, dayOfMonth: Number(day.dateIso.slice(8, 10)), state, isToday: day.isToday };
  });

  const gauge = stockGauge(med);
  const stock: MedRowStock | null = gauge.remaining < 0 ? null : {
    remaining: gauge.remaining,
    total: gauge.total,
    isLow: gauge.isLow,
    daysLeft: computeMedicationDaysLeft(gauge.remaining, keys.length || 1, med.daysOfWeek),
  };

  const due = resolved.doses.some((d) => {
    const dateIso = doseDateAt(med, d, todayIso, nowMin, travelState);
    const ringMin = dateIso === todayIso ? doseAxisMin(d) : d.lastNightMin ?? 0;
    return ringMin <= nowMin && !isDoseTakenOn(med, dateIso, d.originalTime24);
  });
  const badgeState: MedBadgeState = takenToday ? 'taken'
    : allSkipped || !active ? 'skipped'
    : due ? 'due'
    : gauge.isLow ? 'low-stock' : 'upcoming';

  const safety: MedSafetyViewModel = {
    earliestSafeDoseAtMs: computeEarliestSafeDoseAtMs({ med }),
    minimumDoseIntervalMinutes: med.minimumDoseIntervalMinutes,
    refillAlert: computeRefillAlertState(med, med.refillAlertDays ?? 3),
    ledgerEntries: listDoseLedgerEntries(med, 4),
    timeZone,
  };

  return { subtitle: rowSubtitle(med, resolved), badgeState, takenToday, todayDoses, weekCells, stock, safety };
}
