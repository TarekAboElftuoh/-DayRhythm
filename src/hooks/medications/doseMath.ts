import {
  DOSE_LOG_DAYS, NO_TIME_DOSE_KEY, UNCHARGED, doseEntriesOn, doseKeyOf, isDoseTakenOn, materializeDoseLog,
  medDoseKeys,
} from '../../engines/rhythm/medDayContext';
import { followUpOccurrenceKey, recordDoseLedgerEntry, removeDoseLedgerEntry } from '../../engines/rhythm/medicationSafety';
import { addDaysIso } from '../../engines/schedule/travelPause';
import type { MedicationItem } from '../../types/dayrhythm';

export const MAX_STOCK = 500;

export interface DoseChange {
  dateIso: string;
  todayIso: string;
  doseKey: string;
  action: 'take' | 'undo' | 'skip';
  /** Actual tap timestamp in epoch ms for the timestamped dose ledger. */
  takenAtMs?: number;
  /** Optional occurrence key when logging from a specific alarm occurrence. */
  occurrenceKey?: string;
  /** Doses the fasting policy drops that day: never logged, never charged. */
  skippedKeys?: string[];
}

const isTracked = (med: MedicationItem): boolean => typeof med.remainingDoses === 'number' && med.remainingDoses >= 0;

/** Every dose of today's schedule is logged or skipped on that date. */
export function allDosesLogged(med: MedicationItem, dateIso: string, skippedKeys: string[] = []): boolean {
  if (doseEntriesOn(med, dateIso).length === 0) return false;
  return medDoseKeys(med).every((k) => skippedKeys.includes(k) || isDoseTakenOn(med, dateIso, k));
}

/** `takenDates` keeps the verdict of the schedule the day was lived under, so editing the times never rewrites history. */
export function isDayComplete(med: MedicationItem, dateIso: string, skippedKeys: string[] = []): boolean {
  return allDosesLogged(med, dateIso, skippedKeys)
    || Boolean(med.takenDates?.includes(dateIso) && doseEntriesOn(med, dateIso).length > 0);
}

/** Logs or un-logs exactly one dose. Pure and idempotent: repeating a change returns the same object. */
export function applyDose(med: MedicationItem, change: DoseChange): MedicationItem {
  const { dateIso, todayIso, action, skippedKeys = [] } = change;
  const keys = medDoseKeys(med);
  const doseKey = keys.length === 1 ? keys[0] : change.doseKey;
  const entries = doseEntriesOn(med, dateIso);
  const taken = isDoseTakenOn(med, dateIso, doseKey);
  const skips = med.skippedDoseLog?.[dateIso] ?? [];
  const skipped = skips.includes(doseKey);
  // When each dose was last changed, so two devices can tell which log or undo is newer.
  const stamped = (): Record<string, number> => {
    const since = addDaysIso(todayIso, -(DOSE_LOG_DAYS - 1));
    const kept = Object.entries(med.doseStamps ?? {}).filter(([id]) => id >= since);
    return { ...Object.fromEntries(kept), [`${dateIso}|${doseKey}`]: change.takenAtMs ?? Date.now() };
  };
  if (action === 'skip' || (action === 'undo' && skipped)) {
    if (action === 'skip' && (taken || skipped || !keys.includes(doseKey) || dateIso > todayIso)) return med;
    const cutoff = addDaysIso(todayIso, -(DOSE_LOG_DAYS - 1));
    const skippedDoseLog = Object.fromEntries(Object.entries(med.skippedDoseLog ?? {}).filter(([d]) => d >= cutoff));
    const nextSkips = action === 'skip' ? [...skips, doseKey] : skips.filter((k) => k !== doseKey);
    if (nextSkips.length && dateIso >= cutoff) skippedDoseLog[dateIso] = nextSkips;
    else delete skippedDoseLog[dateIso];
    const clearFollowUp = action === 'skip' && change.occurrenceKey &&
      med.doseFollowUp?.occurrenceKey === followUpOccurrenceKey(change.occurrenceKey);
    const updated = { ...med, skippedDoseLog, doseStamps: stamped(), ...(clearFollowUp ? { doseFollowUp: null } : {}) };
    if (action === 'undo' && !allDosesLogged(updated, dateIso, skippedKeys.filter((k) => k !== doseKey))) {
      updated.takenDates = med.takenDates?.filter((d) => d !== dateIso);
    } else if (action === 'skip' && !med.takenDates?.includes(dateIso) && allDosesLogged(updated, dateIso, [...skippedKeys, ...nextSkips])) {
      updated.takenDates = [...(med.takenDates ?? []), dateIso].sort();
    }
    return updated;
  }
  let next: string[];
  let remaining = med.remainingDoses;

  if (action === 'take') {
    if (taken || skipped || !keys.includes(doseKey) || skippedKeys.includes(doseKey)) return med;
    const charged = isTracked(med) && (remaining as number) > 0;
    if (charged) remaining = (remaining as number) - 1;
    next = [...entries, charged ? doseKey : `${doseKey}${UNCHARGED}`];
  } else {
    if (!taken) return med;
    // One dose a day: whatever was logged (also under an older time) is that dose.
    next = keys.length === 1 ? [] : entries.filter((e) => doseKeyOf(e) !== doseKey);
    const refund = entries.filter((e) => !next.includes(e) && !e.endsWith(UNCHARGED)).length;
    if (isTracked(med)) remaining = Math.min(MAX_STOCK, (remaining as number) + refund);
  }

  const doseLog = materializeDoseLog(med, todayIso);
  if (next.length > 0) doseLog[dateIso] = next;
  else delete doseLog[dateIso];
  const cutoff = addDaysIso(todayIso, -(DOSE_LOG_DAYS - 1));
  const otherDates = (med.takenDates ?? []).filter((d) => d !== dateIso && d >= cutoff);
  const ownsLegacyDay = dateIso === todayIso || med.takenDateKey === dateIso;
  const doseLedger = action === 'take'
    ? recordDoseLedgerEntry(med.doseLedger, { dateKey: dateIso, doseKey, takenAtMs: change.takenAtMs ?? Date.now(), occurrenceKey: change.occurrenceKey }, cutoff)
    : removeDoseLedgerEntry(med.doseLedger, { dateKey: dateIso, doseKey, singleDose: keys.length === 1 });
  const draft: MedicationItem = {
    ...med,
    remainingDoses: remaining,
    doseLog,
    doseLedger,
    doseStamps: stamped(),
    ...(action === 'take' ? { doseFollowUp: null } : {}),
    takenDates: otherDates,
    // Legacy fields stay readable by older app versions.
    ...(ownsLegacyDay
      ? { takenDateKey: next.length > 0 ? dateIso : '', takenDosesToday: next.map(doseKeyOf).filter((k) => k !== NO_TIME_DOSE_KEY) }
      : {}),
  };
  return allDosesLogged(draft, dateIso, skippedKeys) ? { ...draft, takenDates: [...otherDates, dateIso].sort() } : draft;
}

/** A past-day chip: clears a fully manually-skipped day, completes missing doses, or clears a complete day. */
export function toggleDay(med: MedicationItem, p: { dateIso: string; todayIso: string; skippedKeys?: string[] }): MedicationItem {
  const keys = medDoseKeys(med);
  const manualSkips = (med.skippedDoseLog?.[p.dateIso] ?? []).filter((k) => keys.includes(k));
  const complete = isDayComplete(med, p.dateIso, p.skippedKeys);
  if (!complete && manualSkips.length > 0 && keys.every((k) => manualSkips.includes(k) || (p.skippedKeys ?? []).includes(k))) {
    return manualSkips.reduce((m, doseKey) => applyDose(m, { ...p, doseKey, action: 'undo' }), med);
  }
  const action = complete ? ('undo' as const) : ('take' as const);
  // Clearing a day also clears doses logged under times that were edited since.
  const changed = action === 'undo' ? [...new Set([...keys, ...doseEntriesOn(med, p.dateIso).map(doseKeyOf)])] : keys;
  const next = changed.reduce((m, doseKey) => applyDose(m, { ...p, doseKey, action }), med);
  // Filling in a past day has no known tap time: it must not move today's safe time or cancel its follow-up.
  return action === 'take' && p.dateIso < p.todayIso && next !== med
    ? { ...next, doseLedger: med.doseLedger, doseFollowUp: med.doseFollowUp } : next;
}

/** The dose a key-less tap means: the latest one already due, else the next one. `minuteOf`: when a moved dose is really due. */
export function pickDoseKey(
  med: MedicationItem, dateIso: string, nowMin: number, skippedKeys: string[] = [], minuteOf: (key: string) => number = keyMinute,
): string | undefined {
  const open = medDoseKeys(med)
    .filter((k) => !skippedKeys.includes(k) && !med.skippedDoseLog?.[dateIso]?.includes(k) && !isDoseTakenOn(med, dateIso, k))
    .sort((a, b) => minuteOf(a) - minuteOf(b) || a.localeCompare(b));
  return open.filter((k) => minuteOf(k) <= nowMin + 30).pop() ?? open[0];
}

/** The dose a key-less undo means: the latest one logged. */
export function lastTakenDoseKey(med: MedicationItem, dateIso: string): string | undefined {
  return doseEntriesOn(med, dateIso).map(doseKeyOf).filter((k) => medDoseKeys(med).includes(k)).sort().pop();
}

function keyMinute(key: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(key);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
}

/**
 * Day of an alert that lost its own date (a snoozed re-ring): alarms never ring before their dose,
 * so a dose 18+ hours ahead of the clock is last night's. Suhoor shifts stay well under that gap.
 */
export function confirmDateFor(med: MedicationItem, doseKey: string | undefined, todayIso: string, nowMin: number): string {
  const keys = medDoseKeys(med);
  const key = doseKey && keys.includes(doseKey) ? doseKey : keys.length === 1 ? keys[0] : '';
  return key && keyMinute(key) - nowMin >= 18 * 60 ? addDaysIso(todayIso, -1) : todayIso;
}

/** 'add' tops up the leftover pills; 'set' replaces the count. The pack size never grows from leftovers. */
export function applyRefill(med: MedicationItem, doses: number, mode: 'set' | 'add' = 'set'): MedicationItem {
  const qty = Math.max(0, Math.min(MAX_STOCK, Math.round(doses)));
  const left = isTracked(med) ? (med.remainingDoses as number) : 0;
  const remainingDoses = Math.min(MAX_STOCK, mode === 'add' ? left + qty : qty);
  const packSize = med.packSize ?? (mode === 'add' && qty > 0 ? qty : undefined);
  const totalDoses = med.totalDoses && med.totalDoses > 0 ? med.totalDoses : packSize ?? remainingDoses;
  return { ...med, remainingDoses, totalDoses, ...(packSize ? { packSize } : {}) };
}

/** Course-end fields after an edit: a blank never erases a real end, a stock guess never survives as one. */
export function mergeCourseEnd(
  med: MedicationItem,
  date: string | undefined,
  source: 'user' | 'gemini'
): Pick<MedicationItem, 'courseEndDate' | 'courseEndSource'> {
  if (date) return { courseEndDate: date, courseEndSource: source };
  if (!med.courseEndSource && isTracked(med)) return { courseEndDate: '', courseEndSource: undefined };
  return { courseEndDate: med.courseEndDate, courseEndSource: med.courseEndSource };
}
