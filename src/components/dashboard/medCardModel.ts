import { formatTime24To12h } from '../../engines/prayerEngine';
import {
  isMedActiveOn, medDoseKeys, NO_TIME_DOSE_KEY, skippedDoseKeys, isDoseTakenOn, type MedDayContext,
} from '../../engines/rhythm/medDayContext';
import { rowSubtitle, selectNextDoses, stockGauge } from '../../engines/rhythm/medCardSelectors';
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
import type { NextDose } from '../medications/card/NextDoseStrip';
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
  const timedKeys = keys.filter((k) => k !== NO_TIME_DOSE_KEY);
  const skipped = skippedDoseKeys(med, ctx);
  const takenToday = isDayComplete(med, todayIso, skipped);
  const allSkipped = keys.length > 0 && skipped.length >= keys.length;

  const todayDoses: DoseChip[] = timedKeys.map((key) => {
    const dose = resolved.doses.find((d) => d.originalTime24 === key);
    return {
      id: key,
      timeLabel: formatTime24To12h(dose?.effectiveTime24 ?? key, 'ar'),
      taken: isDoseTakenOn(med, todayIso, key),
      skipped: skipped.includes(key),
    };
  });

  const weekCells: WeekCell[] = days.map((day) => {
    const daySkipped = skippedDoseKeys(med, day.ctx);
    const scheduled = isMedActiveOn(med, day.dateIso, travelState) && daySkipped.length < keys.length;
    const state: WeekCell['state'] = isDayComplete(med, day.dateIso, daySkipped)
      ? 'taken'
      : !scheduled ? 'off' : day.isToday ? 'pending' : 'missed';
    return { dateIso: day.dateIso, dayLabel: day.shortAr, dayOfMonth: Number(day.dateIso.slice(8, 10)), state, isToday: day.isToday };
  });

  const gauge = stockGauge(med);
  const stock: MedRowStock | null = gauge.remaining < 0 ? null : {
    remaining: gauge.remaining,
    total: gauge.total,
    daysLeft: computeMedicationDaysLeft(gauge.remaining, keys.length || 1, med.daysOfWeek),
  };

  const due = resolved.doses.some((d) => d.effectiveMin <= nowMin && !isDoseTakenOn(med, todayIso, d.originalTime24));
  const badgeState: MedBadgeState = takenToday ? 'taken'
    : allSkipped || !isMedActiveOn(med, todayIso, travelState) ? 'skipped'
    : due ? 'due'
    : gauge.isLow ? 'low-stock' : 'upcoming';

  const safety: MedSafetyViewModel = {
    earliestSafeDoseAtMs: computeEarliestSafeDoseAtMs({ med }),
    minimumDoseIntervalMinutes: med.minimumDoseIntervalMinutes,
    refillAlert: computeRefillAlertState(med),
    ledgerEntries: listDoseLedgerEntries(med, 4),
    timeZone,
  };

  return { subtitle: rowSubtitle(med, resolved), badgeState, takenToday, todayDoses, weekCells, stock, safety };
}

export interface NextDoseModel extends NextDose {
  medId: string;
  doseTime24?: string;
}

/** Same-minute next doses for the strip. `id` is `medId|doseTime24` so each chip maps back to one dose. */
export function buildNextDoseModels(
  medications: readonly MedicationItem[],
  medDay: ResolveMedicationDosesOptions & { dateIso: string },
  nowMin: number,
  travelState?: TravelState
): NextDoseModel[] {
  return selectNextDoses(medications, medDay, nowMin, travelState).map((next) => {
    const med = medications.find((m) => m.id === next.id);
    const effective = med && next.doseTime24
      ? resolveMedicationDosesForDay(med, medDay).doses.find((d) => d.originalTime24 === next.doseTime24)?.effectiveMin
      : undefined;
    return {
      id: `${next.id}|${next.doseTime24 ?? ''}`,
      medId: next.id,
      doseTime24: next.doseTime24,
      name: next.name,
      timeLabel: next.timeLabel ?? '',
      minutesUntil: effective === undefined ? 0 : effective - nowMin,
      fastingShifted: next.isFastingMoved,
    };
  });
}
