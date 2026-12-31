/** Editing dose times mid-day: a dose already handled today moves with its new time, so it never rings again. */
import { UNCHARGED, doseKeyOf, materializeDoseLog, medDoseKeys, NO_TIME_DOSE_KEY } from '../../engines/rhythm/medDayContext';
import { doseLedgerEntryKey } from '../../engines/rhythm/medicationSafety';
import type { MedicationItem } from '../../types/dayrhythm';
import { allDosesLogged } from './doseMath';

const minuteOf = (key: string): number => {
  const [h, m] = key.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : 0;
};
const byMinute = (a: string, b: string) => minuteOf(a) - minuteOf(b);

/**
 * Old key -> new key, only where the edit clearly moved that dose: each is the other's nearest, and closer than half
 * the usual gap between doses. Anything unclear stays due, because a dose that rings again can be skipped and a silenced one is lost.
 */
function renamedKeys(before: string[], after: string[]): Map<string, string> {
  const gone = before.filter((k) => !after.includes(k)).sort(byMinute);
  const fresh = after.filter((k) => !before.includes(k)).sort(byMinute);
  const apart = (a: string, b: string) => Math.abs(minuteOf(a) - minuteOf(b));
  const nearest = (key: string, list: string[]) => [...list].sort((a, b) => apart(a, key) - apart(b, key))[0];
  const limit = 1440 / after.length / 2;
  return new Map(gone.flatMap((old): [string, string][] => {
    const key = nearest(old, fresh);
    return key !== undefined && nearest(key, gone) === old && apart(old, key) <= limit ? [[old, key]] : [];
  }));
}

export function carryTodayDoses(before: MedicationItem, after: MedicationItem, todayIso: string, nowMs = Date.now()): MedicationItem {
  const oldKeys = medDoseKeys(before);
  const newKeys = medDoseKeys(after);
  if (oldKeys.length === newKeys.length && oldKeys.every((k) => newKeys.includes(k))) return after;
  const log = materializeDoseLog(before, todayIso);
  // One dose a day: whatever was logged, also under an older time, is that dose.
  const entries = (log[todayIso] ?? []).map((e) => (oldKeys.length === 1 ? oldKeys[0] + (e.endsWith(UNCHARGED) ? UNCHARGED : '') : e));
  const skips = before.skippedDoseLog?.[todayIso] ?? [];
  const renamed = renamedKeys(oldKeys, newKeys);
  const nameOf = (key: string) => renamed.get(key) ?? key;
  const today = entries.map((e) => nameOf(doseKeyOf(e)) + (e.endsWith(UNCHARGED) ? UNCHARGED : ''));

  const doseLedger = Object.fromEntries(Object.entries(before.doseLedger ?? {}).map(([id, entry]) => {
    const old = oldKeys.length === 1 ? oldKeys[0] : entry.doseKey;
    if (entry.dateKey !== todayIso || !renamed.has(old)) return [id, entry];
    return [doseLedgerEntryKey(todayIso, nameOf(old)), { ...entry, doseKey: nameOf(old) }];
  }));
  const doseStamps = { ...before.doseStamps };
  // Stamped even without a log, so another device's older copy cannot override the moved dose.
  for (const [old, key] of renamed) doseStamps[`${todayIso}|${key}`] = doseStamps[`${todayIso}|${old}`] ?? nowMs;

  const out: MedicationItem = {
    ...after,
    doseLog: today.length ? { ...log, [todayIso]: today } : log,
    doseLedger,
    doseStamps,
    ...(skips.length ? { skippedDoseLog: { ...before.skippedDoseLog, [todayIso]: skips.map(nameOf) } } : {}),
    ...(before.takenDateKey === todayIso
      ? { takenDosesToday: today.map(doseKeyOf).filter((k) => k !== NO_TIME_DOSE_KEY) } : {}),
    takenDates: (before.takenDates ?? []).filter((d) => d !== todayIso),
  };
  return allDosesLogged(out, todayIso, skips.map(nameOf)) ? { ...out, takenDates: [...out.takenDates!, todayIso].sort() } : out;
}
