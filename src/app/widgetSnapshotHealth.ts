import type {
  DailyRhythmPlan,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  TravelState,
} from '../types/dayrhythm';
import type { WidgetNextDoseSummary } from '../types/rhythm/waveTwo';
import { formatMinutes12h, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { addDaysIso } from '../engines/schedule/travelPause';
import { DOSE_OVERDUE_MIN, isDoseInDueWindow } from '../engines/rhythm/doseDueWindow';
import { lastNightBedAbs } from '../engines/rhythm/eveningBedtime';
import { doseAxisMin, doseDateAt } from '../engines/rhythm/lateDose';
import { FRIDAY_WEEKDAY, resolvePrayerWindow, weekdayOfIso } from '../engines/prayer/prayerWindows';
import { prayerPreBuffer } from '../engines/prayer/prayerGuard';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import {
  isDoseTakenOn,
  isMedActiveOn,
  medDoseKeys,
  NO_TIME_DOSE_KEY,
} from '../engines/rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs } from '../engines/rhythm/medicationSafety';
import {
  resolveMedicationDosesForDay,
  type ResolveMedicationDosesOptions,
} from '../engines/rhythm/medicationSchedule';
import { medOccurrenceKey } from '../engines/rhythm/nativeAlarms';

export interface DeriveWidgetNextDoseInput {
  medications: readonly MedicationItem[];
  prayers: readonly PrayerTimeItem[];
  dailyRhythmPlan: Pick<DailyRhythmPlan, 'bedtimeMin' | 'sunriseMin' | 'maghribMin'>
    & Partial<Pick<DailyRhythmPlan, 'isFastingToday' | 'dayStartMin' | 'todaySuhoorStartMin' | 'previousBedtimeAbsMin'>>;
  lifeProfile?: LifeProfile;
  travelState?: TravelState;
  todayIso: string;
  timeZone: string;
  nowMs?: number;
}

function buildDoseOptions(input: DeriveWidgetNextDoseInput): ResolveMedicationDosesOptions {
  const adhan = (id: string) => input.prayers.find((p) => p.id === id)?.adhanMinutes;
  const fajrMin = adhan('fajr') ?? 4 * 60 + 45;
  const maghribMin = adhan('maghrib') ?? input.dailyRhythmPlan.maghribMin ?? 17 * 60 + 30;
  const weekday = weekdayOfIso(input.todayIso);
  const maghrib = resolvePrayerWindow(
    { id: 'maghrib', adhanMinutes: maghribMin },
    input.lifeProfile,
    weekday === FRIDAY_WEEKDAY,
    adhan('isha'),
  );
  const wake = input.dailyRhythmPlan.todaySuhoorStartMin ?? input.dailyRhythmPlan.dayStartMin;
  let suhoorMin = Math.min(fajrMin - 15, fajrMin - prayerPreBuffer(input.lifeProfile) - 5);
  if (typeof wake === 'number' && Number.isFinite(wake) && wake < fajrMin && wake > suhoorMin) {
    suhoorMin = wake;
  }
  return {
    dateIso: input.todayIso,
    timeZone: input.timeZone,
    isFastingToday: Boolean(input.dailyRhythmPlan.isFastingToday),
    fajrMin,
    maghribMin,
    suhoorMin,
    iftarMin: maghrib.startMin + 15,
    anchorCtx: {
      prayers: [...input.prayers],
      plan: {
        dayStartMin: input.dailyRhythmPlan.dayStartMin ?? input.dailyRhythmPlan.sunriseMin,
        bedtimeMin: input.dailyRhythmPlan.bedtimeMin,
        weekday,
      },
      profile: input.lifeProfile,
      lastNightBedAbs: () => lastNightBedAbs(input.todayIso, input.dailyRhythmPlan, input.lifeProfile),
    },
  };
}

function latestTakenAtMsOn(med: MedicationItem, dateIso: string, doseKey: string): number {
  let latest = 0;
  for (const entry of Object.values(med.doseLedger ?? {})) {
    if (entry.dateKey === dateIso && entry.doseKey === doseKey && entry.takenAtMs > latest) {
      latest = entry.takenAtMs;
    }
  }
  return latest;
}

/**
 * Derives live next-dose summary (with `earliestSafeDoseAtMs`, `occurrenceKey`, and undo metadata)
 * from active medications for both Android widgets (`2B3`) and Quick Overlay (`2A3`).
 */
export function deriveWidgetNextDose(input: DeriveWidgetNextDoseInput): WidgetNextDoseSummary | null {
  if (!input.medications.length) return null;
  const doseOpts = buildDoseOptions(input);

  const nowMin = getNowMinutesInTimeZone(input.timeZone, new Date(input.nowMs ?? Date.now()));

  const untakenTimed: Array<{ sortMin: number; base: Omit<WidgetNextDoseSummary, 'remainingDoses' | 'taken' | 'canUndo'> }> = [];
  const untakenUntimed: Array<Omit<WidgetNextDoseSummary, 'remainingDoses' | 'taken' | 'canUndo'>> = [];
  const takenToday: Array<{ sortMs: number; sortMin: number; base: Omit<WidgetNextDoseSummary, 'remainingDoses' | 'taken' | 'canUndo'> }> = [];

  const yesterdayIso = addDaysIso(input.todayIso, -1);
  for (const med of input.medications) {
    const activeToday = isMedActiveOn(med, input.todayIso, input.travelState);
    const activeYesterday = nowMin < DOSE_OVERDUE_MIN && isMedActiveOn(med, yesterdayIso, input.travelState);
    if (!activeToday && !activeYesterday) continue;
    const keys = medDoseKeys(med);
    if (keys.every((k) => !k || k === NO_TIME_DOSE_KEY)) {
      if (!activeToday || med.skippedDoseLog?.[input.todayIso]?.includes(NO_TIME_DOSE_KEY)) continue;
      const taken = isDoseTakenOn(med, input.todayIso);
      const base = {
        medicationId: med.id,
        name: med.name,
        doseTime24: NO_TIME_DOSE_KEY,
        time12h: 'اليوم',
        occurrenceKey: `med_${med.id}_${input.todayIso}_${NO_TIME_DOSE_KEY}`,
        earliestSafeDoseAtMs: taken ? null : (computeEarliestSafeDoseAtMs({ med }) ?? null),
      };
      if (taken) {
        takenToday.push({ sortMs: latestTakenAtMsOn(med, input.todayIso, NO_TIME_DOSE_KEY), sortMin: -1, base });
      } else {
        untakenUntimed.push(base);
      }
      continue;
    }

    const seenLate = new Set<string>();
    if (activeToday) {
      const resolved = resolveMedicationDosesForDay(med, doseOpts);
      for (const dose of resolved.doses) {
        const doseDay = doseDateAt(med, dose, input.todayIso, nowMin, input.travelState);
        const sortMin = doseDay === input.todayIso ? doseAxisMin(dose) : dose.lastNightMin ?? dose.effectiveMin;
        const taken = isDoseTakenOn(med, doseDay, dose.originalTime24);
        const occurrenceKey = medOccurrenceKey(med.id, dose, doseDay);
        const scheduledAtMs = zonedMinuteToEpochMs(input.todayIso, sortMin, input.timeZone);
        if (doseDay === yesterdayIso) seenLate.add(dose.originalTime24);
        const base = {
          medicationId: med.id,
          name: med.name,
          doseTime24: dose.originalTime24,
          ...(doseDay !== input.todayIso ? { dateIso: doseDay } : {}),
          time12h: formatMinutes12h(dose.effectiveMin, 'ar'),
          occurrenceKey,
          earliestSafeDoseAtMs: taken ? null : (computeEarliestSafeDoseAtMs({ med, scheduledAtMs }) ?? null),
        };
        if (taken) {
          takenToday.push({
            sortMs: latestTakenAtMsOn(med, doseDay, dose.originalTime24),
            sortMin,
            base,
          });
        } else {
          untakenTimed.push({ sortMin, base });
        }
      }
    }
    if (activeYesterday) {
      const yResolved = resolveMedicationDosesForDay(med, { ...doseOpts, dateIso: yesterdayIso });
      for (const dose of yResolved.doses) {
        if (dose.nextDay || seenLate.has(dose.originalTime24)) continue;
        const ringMin = dose.effectiveMin - 1440;
        if (!isDoseInDueWindow(ringMin, nowMin)) continue;
        if (isDoseTakenOn(med, yesterdayIso, dose.originalTime24) || med.skippedDoseLog?.[yesterdayIso]?.includes(dose.originalTime24)) continue;
        const scheduledAtMs = zonedMinuteToEpochMs(yesterdayIso, dose.effectiveMin, input.timeZone);
        untakenTimed.push({
          sortMin: ringMin,
          base: {
            medicationId: med.id,
            name: med.name,
            doseTime24: dose.originalTime24,
            dateIso: yesterdayIso,
            time12h: formatMinutes12h(dose.effectiveMin, 'ar'),
            occurrenceKey: medOccurrenceKey(med.id, dose, yesterdayIso),
            earliestSafeDoseAtMs: computeEarliestSafeDoseAtMs({ med, scheduledAtMs }) ?? null,
          },
        });
      }
    }
  }

  const remaining = untakenTimed.length + untakenUntimed.length;
  if (untakenTimed.length > 0) {
    untakenTimed.sort((a, b) => a.sortMin - b.sortMin || a.base.medicationId.localeCompare(b.base.medicationId));
    return { ...untakenTimed[0].base, remainingDoses: remaining, taken: false, canUndo: false };
  }
  if (untakenUntimed.length > 0) {
    return { ...untakenUntimed[0], remainingDoses: remaining, taken: false, canUndo: false };
  }
  if (takenToday.length > 0) {
    takenToday.sort((a, b) => b.sortMs - a.sortMs || b.sortMin - a.sortMin);
    return { ...takenToday[0].base, remainingDoses: 0, taken: true, canUndo: true };
  }
  return null;
}
