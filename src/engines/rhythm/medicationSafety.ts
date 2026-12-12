import type { NativeMedicationSafetyFields } from '../../services/nativeBridgeTypes';
import type { LifeProfile, MedicationItem, PrayerTimeItem } from '../../types/dayrhythm';
import {
  MEDICATION_FOLLOW_UP_MINUTES,
  MEDICATION_REFILL_THRESHOLD_DAYS,
  type MedicationDoseFollowUp,
  type MedicationDoseLedgerEntry,
} from '../../types/rhythm/waveOne';
import { prayerPreBuffer } from '../prayer/prayerGuard';
import { resolvePrayerWindows, weekdayOfIso, type PrayerWindowProfile } from '../prayer/prayerWindows';
import { wrap1440 } from './constants';
import { doseEntriesOn, doseKeyOf, isDoseTakenOn, medDoseKeys } from './medDayContext';
import { computeMedicationDaysLeft } from './medicationSchedule';

const FOLLOW_UP_SUFFIX = '__followup';

export function doseLedgerEntryKey(dateKey: string, doseKey: string, occurrenceKey?: string): string {
  const cleanOcc = occurrenceKey?.trim();
  return cleanOcc || `${dateKey}|${doseKey}`;
}

/** Records actual tap time for one dose in the 31-day timestamped ledger (immutable). */
export function recordDoseLedgerEntry(
  ledger: Record<string, MedicationDoseLedgerEntry> | undefined,
  entry: MedicationDoseLedgerEntry & { occurrenceKey?: string },
  cutoffDateKey?: string
): Record<string, MedicationDoseLedgerEntry> {
  const out: Record<string, MedicationDoseLedgerEntry> = {};
  for (const [key, item] of Object.entries(ledger ?? {})) {
    if (cutoffDateKey && item.dateKey < cutoffDateKey) continue;
    if (item.dateKey === entry.dateKey && item.doseKey === entry.doseKey) continue;
    out[key] = item;
  }
  const nextKey = doseLedgerEntryKey(entry.dateKey, entry.doseKey, entry.occurrenceKey);
  out[nextKey] = {
    dateKey: entry.dateKey,
    doseKey: entry.doseKey,
    takenAtMs: Math.max(1, Math.round(entry.takenAtMs)),
  };
  return out;
}

/** Removes matching timestamped ledger entries when a dose is un-taken (immutable). */
export function removeDoseLedgerEntry(
  ledger: Record<string, MedicationDoseLedgerEntry> | undefined,
  params: { dateKey: string; doseKey: string; singleDose?: boolean }
): Record<string, MedicationDoseLedgerEntry> {
  const out: Record<string, MedicationDoseLedgerEntry> = {};
  for (const [key, item] of Object.entries(ledger ?? {})) {
    const sameDay = item.dateKey === params.dateKey;
    if (sameDay && (params.singleDose || item.doseKey === params.doseKey)) continue;
    out[key] = item;
  }
  return out;
}

/** Returns timestamped dose ledger entries sorted newest-first. */
export function listDoseLedgerEntries(
  med: Pick<MedicationItem, 'doseLedger'>,
  limit?: number
): MedicationDoseLedgerEntry[] {
  const list = Object.values(med.doseLedger ?? {})
    .filter((e) => Boolean(e?.dateKey && e?.doseKey) && Number.isFinite(e.takenAtMs) && e.takenAtMs > 0)
    .sort((a, b) => b.takenAtMs - a.takenAtMs);
  return typeof limit === 'number' && limit > 0 ? list.slice(0, limit) : list;
}

/** Most recent timestamped dose from the ledger, or null if none is recorded. */
export function getLastTakenDoseEntry(
  med: Pick<MedicationItem, 'doseLedger'>
): MedicationDoseLedgerEntry | null {
  return listDoseLedgerEntries(med, 1)[0] ?? null;
}

/**
 * Unified dose count for one date (LEAD-2 parity between chart and daily card).
 * Reads doseLog/legacy fields AND doseLedger so partial days are always counted accurately.
 */
export function countDosesTakenOnDate(med: MedicationItem, dateIso: string): number {
  const keys = new Set(doseEntriesOn(med, dateIso).map(doseKeyOf).filter(Boolean));
  for (const entry of Object.values(med.doseLedger ?? {})) {
    if (entry.dateKey === dateIso && entry.doseKey) keys.add(doseKeyOf(entry.doseKey));
  }
  return keys.size;
}

/**
 * Earliest safe time for the next dose:
 * max(scheduledAtMs, lastTakenAtMs + minimumDoseIntervalMinutes).
 * Respects medication boundary: returns undefined when no user spacing is configured or no prior dose exists.
 */
export function computeEarliestSafeDoseAtMs(params: {
  med: Pick<MedicationItem, 'doseLedger' | 'minimumDoseIntervalMinutes'>;
  scheduledAtMs?: number;
}): number | undefined {
  const intervalMin = params.med.minimumDoseIntervalMinutes;
  if (typeof intervalMin !== 'number' || !Number.isFinite(intervalMin) || intervalMin <= 0) {
    return undefined;
  }
  const last = getLastTakenDoseEntry(params.med);
  if (!last) return undefined;
  const spacingFloorMs = last.takenAtMs + Math.round(intervalMin) * 60_000;
  if (typeof params.scheduledAtMs === 'number' && Number.isFinite(params.scheduledAtMs)) {
    return Math.max(params.scheduledAtMs, spacingFloorMs);
  }
  return spacingFloorMs;
}

export function isDoseBeforeEarliestSafe(nowMs: number, earliestSafeDoseAtMs?: number): boolean {
  return (
    typeof earliestSafeDoseAtMs === 'number' &&
    Number.isFinite(earliestSafeDoseAtMs) &&
    nowMs < earliestSafeDoseAtMs
  );
}

export interface MedicationRefillAlertState {
  tracked: boolean;
  shouldAlert: boolean;
  urgency: 'untracked' | 'ok' | 'soon' | 'empty';
  remainingDoses: number;
  daysLeft: number;
  thresholdDays: number;
}

/** Computes 5-day refill alert state from remaining supply and daily schedule. */
export function computeRefillAlertState(
  med: MedicationItem,
  thresholdDays: number = MEDICATION_REFILL_THRESHOLD_DAYS
): MedicationRefillAlertState {
  const safeThreshold = Math.max(1, Math.min(14, Math.round(thresholdDays)));
  if (typeof med.remainingDoses !== 'number' || !Number.isFinite(med.remainingDoses) || med.remainingDoses < 0) {
    return {
      tracked: false,
      shouldAlert: false,
      urgency: 'untracked',
      remainingDoses: -1,
      daysLeft: Number.POSITIVE_INFINITY,
      thresholdDays: safeThreshold,
    };
  }
  const dosesPerDay = Math.max(1, medDoseKeys(med).length);
  const daysLeft = computeMedicationDaysLeft(med.remainingDoses, dosesPerDay, med.daysOfWeek);
  const urgency: MedicationRefillAlertState['urgency'] =
    med.remainingDoses === 0 ? 'empty' : daysLeft <= safeThreshold ? 'soon' : 'ok';
  return {
    tracked: true,
    shouldAlert: urgency === 'empty' || urgency === 'soon',
    urgency,
    remainingDoses: med.remainingDoses,
    daysLeft,
    thresholdDays: safeThreshold,
  };
}

/** True when a minute-of-day falls inside sleep sanctuary or any obligatory prayer window (D2). */
export function isMinuteInSanctuary(params: {
  minOfDay: number;
  prayers?: ReadonlyArray<Pick<PrayerTimeItem, 'id' | 'adhanMinutes' | 'isObligatory'>>;
  profile?: PrayerWindowProfile & Partial<Pick<LifeProfile, 'adhanLeadMinutes'>>;
  dateIso?: string;
  isAsleepAt?: (min: number) => boolean;
}): boolean {
  const min = wrap1440(params.minOfDay);
  if (params.isAsleepAt?.(min)) return true;
  if (!params.prayers?.length) return false;
  const preBuffer = prayerPreBuffer(
    typeof params.profile?.adhanLeadMinutes === 'number'
      ? { adhanLeadMinutes: params.profile.adhanLeadMinutes }
      : undefined
  );
  const weekday = weekdayOfIso(params.dateIso);
  for (const { prayer, durationMin } of resolvePrayerWindows([...params.prayers], params.profile, weekday)) {
    const start = wrap1440(prayer.adhanMinutes - preBuffer);
    const span = Math.max(1, preBuffer + durationMin);
    if (wrap1440(min - start) < span) return true;
  }
  return false;
}

export function followUpOccurrenceKey(occurrenceKey: string): string {
  return occurrenceKey.endsWith(FOLLOW_UP_SUFFIX) ? occurrenceKey : `${occurrenceKey}${FOLLOW_UP_SUFFIX}`;
}

export function isFollowUpOccurrenceKey(occurrenceKey?: string): boolean {
  return Boolean(occurrenceKey?.endsWith(FOLLOW_UP_SUFFIX));
}

/**
 * Schedules at most ONE follow-up reminder 30 minutes after an unacknowledged dose.
 * Respects prayer/sleep sanctuary (D2): returns null if already taken, already followed up, or due in sanctuary.
 */
export function planMedicationDoseFollowUp(params: {
  med: MedicationItem;
  occurrenceKey: string;
  scheduledAtMs: number;
  dateIso: string;
  doseKey: string;
  isSanctuaryAt: (dueAtMs: number) => boolean;
  alreadySentFollowUp?: boolean;
}): MedicationDoseFollowUp | null {
  if (params.alreadySentFollowUp || isFollowUpOccurrenceKey(params.occurrenceKey)) return null;
  if (isDoseTakenOn(params.med, params.dateIso, params.doseKey)) return null;
  const dueAtMs = Math.round(params.scheduledAtMs) + MEDICATION_FOLLOW_UP_MINUTES * 60_000;
  if (!Number.isFinite(dueAtMs) || params.isSanctuaryAt(dueAtMs)) return null;
  return {
    occurrenceKey: followUpOccurrenceKey(params.occurrenceKey),
    dueAtMs,
  };
}

/** Builds the 1A0 native bridge safety contract fields for Android & Windows medication alerts. */
export function buildNativeMedicationSafetyFields(params: {
  med: MedicationItem;
  scheduledAtMs?: number;
  doseFollowUp?: MedicationDoseFollowUp | null;
}): NativeMedicationSafetyFields {
  const earliestSafeDoseAtMs = computeEarliestSafeDoseAtMs({
    med: params.med,
    scheduledAtMs: params.scheduledAtMs,
  });
  const interval = params.med.minimumDoseIntervalMinutes;
  const hasInterval = typeof interval === 'number' && Number.isFinite(interval) && interval > 0;
  const hasStock = typeof params.med.remainingDoses === 'number' && Number.isFinite(params.med.remainingDoses) && params.med.remainingDoses >= 0;
  return {
    ...(earliestSafeDoseAtMs !== undefined ? { earliestSafeDoseAtMs } : {}),
    ...(hasInterval ? { minimumDoseIntervalMinutes: Math.round(interval) } : {}),
    ...(hasStock ? { remainingDoses: params.med.remainingDoses } : {}),
    ...(params.doseFollowUp !== undefined ? { doseFollowUp: params.doseFollowUp } : {}),
  };
}
