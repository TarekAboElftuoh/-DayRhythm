import type { DailyRhythmPlan, LifeProfile, MedicationItem, PrayerTimeItem, TravelState } from '../../types/dayrhythm';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { FRIDAY_WEEKDAY, resolvePrayerWindow, weekdayOfIso } from '../prayer/prayerWindows';
import { addDaysIso, isTravelActiveOn } from '../schedule/travelPause';
import { wrap1440 } from './constants';
import { resolveMedicationDosesForDay, type ResolveMedicationDosesOptions } from './medicationSchedule';
import { lastNightBedAbs } from './eveningBedtime';
import { isFastingDay } from './seasonalSleep';

/** Dose key of a medication that has no clock time. */
export const NO_TIME_DOSE_KEY = 'day';
/** A log entry with this suffix took no pill from the stock, so undoing it refunds nothing. */
export const UNCHARGED = '~';
export const DOSE_LOG_DAYS = 31;

export interface MedDayContext extends ResolveMedicationDosesOptions {
  dateIso: string;
  suhoorMin: number;
  iftarMin: number;
  isAsleepAt: (min: number) => boolean;
}

/** One day's medication rules. Reads prayer times and durations, never changes them. */
export function buildMedDayContext(p: {
  dateIso: string;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile?: LifeProfile;
  isFasting?: boolean;
  timeZone?: string;
}): MedDayContext {
  const adhan = (id: string) => p.prayers.find((x) => x.id === id)?.adhanMinutes;
  const fajrMin = adhan('fajr') ?? 4 * 60 + 45;
  const maghribMin = adhan('maghrib') ?? 17 * 60 + 30;
  const weekday = weekdayOfIso(p.dateIso);
  const isFriday = weekday === FRIDAY_WEEKDAY;
  const maghrib = resolvePrayerWindow({ id: 'maghrib', adhanMinutes: maghribMin }, p.profile, isFriday, adhan('isha'));

  // Suhoor: 15 min before Fajr, earlier when the pre-adhan buffer is wide, never before waking.
  const wake = p.plan.todaySuhoorStartMin ?? p.plan.dayStartMin;
  let suhoorMin = Math.min(fajrMin - 15, fajrMin - prayerPreBuffer(p.profile) - 5);
  if (Number.isFinite(wake) && wake < fajrMin && wake > suhoorMin) suhoorMin = wake;

  // This morning's wake is dayStartMin; plan.wakeMin is tonight's, so it must not mute a Suhoor dose.
  const bed = p.plan.bedtimeMin;
  const rise = p.plan.dayStartMin;
  const sleepLen = wrap1440(rise - bed);
  const hasSleep = Number.isFinite(sleepLen) && sleepLen > 0 && sleepLen < 900;
  return {
    dateIso: p.dateIso,
    ...(p.timeZone ? { timeZone: p.timeZone } : {}),
    isFastingToday: p.isFasting ?? Boolean(p.plan.isFastingToday),
    fajrMin,
    maghribMin,
    suhoorMin: wrap1440(suhoorMin),
    iftarMin: wrap1440(maghrib.endMin + 5),
    anchorCtx: {
      prayers: p.prayers,
      plan: { dayStartMin: rise, bedtimeMin: bed, weekday: weekday ?? p.plan.weekday },
      lastNightBedAbs: () => lastNightBedAbs(p.dateIso, p.plan, p.profile),
      profile: p.profile,
    },
    isAsleepAt: (min) => hasSleep && wrap1440(min - bed) < sleepLen,
  };
}

/** Context for any day. Other days reuse today's prayer clock; fasting comes from that date. */
export function medDayContextOn(dateIso: string, p: {
  todayIso: string;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  timeZone: string;
  specialFastDecisions?: Record<string, 'fasting' | 'normal'>;
}): MedDayContext {
  // shortcut: a one-off fasting switch is not stored per day, so a past day only knows weekly fasts, Ramadan and special-fast answers.
  const isFasting = dateIso === p.todayIso ? undefined : isFastingDay({
    weekday: weekdayOfIso(dateIso) ?? 0,
    fastingDays: p.profile.fastingDays,
    dateIso,
    timeZone: p.timeZone,
    fastingOverride: p.specialFastDecisions?.[dateIso] ?? 'auto',
  });
  return buildMedDayContext({ ...p, dateIso, isFasting });
}

/** An unsourced date on a stock-tracked medication was only a guess from its stock, so it is not a course end. */
export function realCourseEnd(med: MedicationItem): string {
  if (!med.courseEndDate) return '';
  const isStockGuess = !med.courseEndSource && typeof med.remainingDoses === 'number' && med.remainingDoses >= 0;
  return isStockGuess ? '' : med.courseEndDate;
}

/** The only rule for "is this medication due on this date": days, course dates and travel pause. */
export function isMedActiveOn(med: MedicationItem, dateIso: string, travel?: TravelState): boolean {
  const weekday = weekdayOfIso(dateIso);
  if (weekday !== undefined && med.daysOfWeek?.length && !med.daysOfWeek.includes(weekday)) return false;
  const end = realCourseEnd(med);
  if (end && end < dateIso) return false;
  if (med.createdDate && dateIso < med.createdDate) return false;
  return !(isTravelActiveOn(travel, dateIso) && travel?.deferredMedIds?.includes(med.id));
}

export function medDoseKeys(med: MedicationItem): string[] {
  if (med.times24?.length) return med.times24;
  return [med.time24 || NO_TIME_DOSE_KEY];
}

export const doseKeyOf = (entry: string): string => (entry.endsWith(UNCHARGED) ? entry.slice(0, -1) : entry);

function baseDoseEntriesOn(med: MedicationItem, dateIso: string): string[] {
  const logged = med.doseLog?.[dateIso];
  if (logged) return logged;
  const keys = medDoseKeys(med);
  if (dateIso && med.takenDateKey === dateIso) return keys.length > 1 ? med.takenDosesToday ?? [] : keys;
  return (med.takenDates ?? []).includes(dateIso) ? keys : [];
}

/** Logged entries of one date; merges doseLog/legacy fields with valid doseLedger entries (LEAD-2 parity). */
export function doseEntriesOn(med: MedicationItem, dateIso: string): string[] {
  const base = baseDoseEntriesOn(med, dateIso);
  if (!dateIso || !med.doseLedger) return base;
  const seen = new Set(base.map(doseKeyOf).filter(Boolean));
  let merged: string[] | null = null;
  for (const entry of Object.values(med.doseLedger)) {
    if (!entry || entry.dateKey !== dateIso || !entry.doseKey) continue;
    if (!Number.isFinite(entry.takenAtMs) || entry.takenAtMs <= 0) continue;
    const key = doseKeyOf(entry.doseKey);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    if (!merged) merged = [...base];
    merged.push(`${key}${UNCHARGED}`);
  }
  return merged ?? base;
}

export function isDoseTakenOn(med: MedicationItem, dateIso: string, doseKey?: string): boolean {
  const keys = medDoseKeys(med);
  const taken = doseEntriesOn(med, dateIso).map(doseKeyOf);
  if (keys.length <= 1) return taken.length > 0;
  return doseKey ? taken.includes(doseKey) : keys.every((k) => taken.includes(k));
}

/** Doses on day 1 scheduled before the medication was created: never count as missed unless taken. */
export function preCreationDoseKeys(med: MedicationItem, dateIso: string, ctx?: ResolveMedicationDosesOptions | null): string[] {
  if (!med.createdDate || dateIso !== med.createdDate || typeof med.createdMinute !== 'number') return [];
  const resolved = ctx ? resolveMedicationDosesForDay(med, ctx).doses : null;
  return medDoseKeys(med).filter((k) => {
    if (k === NO_TIME_DOSE_KEY || isDoseTakenOn(med, dateIso, k)) return false;
    const dose = resolved?.find((d) => d.originalTime24 === k);
    if (dose) return !dose.nextDay && dose.effectiveMin < med.createdMinute!;
    const m = /^(\d{1,2}):(\d{2})$/.exec(k);
    return Boolean(m && Number(m[1]) * 60 + Number(m[2]) < med.createdMinute!);
  });
}

export function skippedDoseKeys(med: MedicationItem, ctx?: ResolveMedicationDosesOptions | null): string[] {
  const manual = ctx?.dateIso ? med.skippedDoseLog?.[ctx.dateIso] ?? [] : [];
  const preCreated = ctx?.dateIso ? preCreationDoseKeys(med, ctx.dateIso, ctx) : [];
  const base = preCreated.length ? [...new Set([...manual, ...preCreated])] : manual;
  if (!ctx?.isFastingToday || med.fastingPolicy !== 'skip') return base;
  const due = resolveMedicationDosesForDay(med, ctx).doses.map((d) => d.originalTime24);
  return medDoseKeys(med).filter((k) => base.includes(k) || (k !== NO_TIME_DOSE_KEY && !due.includes(k)));
}

/** 31-day dose log, with legacy fields and doseLedger folded in. */
export function materializeDoseLog(med: MedicationItem, todayIso: string): Record<string, string[]> {
  const cutoff = addDaysIso(todayIso, -(DOSE_LOG_DAYS - 1));
  const ledgerDates = Object.values(med.doseLedger ?? {})
    .filter((e) => Boolean(e?.dateKey && e?.doseKey) && Number.isFinite(e.takenAtMs) && e.takenAtMs > 0)
    .map((e) => e.dateKey);
  const dates = new Set([
    ...Object.keys(med.doseLog ?? {}),
    ...(med.takenDates ?? []),
    ...(med.takenDateKey ? [med.takenDateKey] : []),
    ...ledgerDates,
  ]);
  const out: Record<string, string[]> = {};
  for (const d of [...dates].sort()) {
    const entries = d >= cutoff ? doseEntriesOn(med, d) : [];
    if (entries.length > 0) out[d] = entries;
  }
  return out;
}

/** Same, for a signal from another device: its explicit date first, then the alarm identity it carries. */
export function medDateOfSignal(...parts: Array<unknown>): string | undefined {
  for (const part of parts) {
    const o = (part ?? {}) as Record<string, unknown>;
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(o.dateIso ?? '')) ? String(o.dateIso) : undefined;
    const found = date ?? medDateFromAlert({ occurrenceKey: o.occurrenceKey, alarmId: o.alarmId ?? o.alertId });
    if (found) return found;
  }
  return undefined;
}

/** The day an alarm belongs to, read from the alarm itself; undefined when it carries no date. */
export function medDateFromAlert(a: { occurrenceKey?: unknown; alarmId?: unknown }): string | undefined {
  const fromKey = /^med_.*_(\d{4}-\d{2}-\d{2})_\d+(?:__followup)?$/.exec(String(a.occurrenceKey ?? ''));
  const fromId = /^med_(\d{4}-\d{2}-\d{2})_/.exec(String(a.alarmId ?? ''));
  return fromKey?.[1] ?? fromId?.[1];
}
