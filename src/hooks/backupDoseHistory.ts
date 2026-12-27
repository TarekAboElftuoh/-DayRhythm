/** A replaced schedule must not forget what was already taken or skipped on this device. */
import { doseEntriesOn, doseKeyOf, medDoseKeys } from '../engines/rhythm/medDayContext';
import type { MedicationItem } from '../types/dayrhythm';
import { mergeMedDoses } from './medications/doseMerge';

const datesOf = (med: MedicationItem): string[] => [...new Set([
  ...Object.keys(med.doseLog ?? {}), ...Object.keys(med.skippedDoseLog ?? {}), ...(med.takenDates ?? []),
  ...Object.values(med.doseLedger ?? {}).map((e) => e.dateKey),
])];

/** One dose a day whose time moved is still the same dose: rename its history to the new time. */
function moveSingleDose(med: MedicationItem, to: string): MedicationItem {
  const from = medDoseKeys(med);
  if (from.length !== 1 || from[0] === to) return med;
  const rename = (entry: string) => (doseKeyOf(entry) === from[0] ? entry.replace(from[0], to) : entry);
  const renameLog = (log: Record<string, string[]>) =>
    Object.fromEntries(Object.entries(log).map(([date, entries]) => [date, entries.map(rename)]));
  return {
    ...med,
    time24: to,
    times24: [to],
    doseLog: renameLog(Object.fromEntries(datesOf(med).map((d) => [d, doseEntriesOn(med, d)]))),
    skippedDoseLog: renameLog(med.skippedDoseLog ?? {}),
    takenDosesToday: med.takenDosesToday?.map(rename),
    doseLedger: med.doseLedger && Object.fromEntries(
      Object.entries(med.doseLedger).map(([id, e]) => [id, { ...e, doseKey: rename(e.doseKey) }])),
    doseStamps: med.doseStamps && Object.fromEntries(
      Object.entries(med.doseStamps).map(([id, ms]) => [id.replace(`|${from[0]}`, `|${to}`), ms])),
  };
}

export function keepDoseHistory(file: MedicationItem, mine: MedicationItem, today: string): MedicationItem {
  const keys = medDoseKeys(file);
  const device = keys.length === 1 ? moveSingleDose(mine, keys[0]) : mine;
  const merged = mergeMedDoses(file, device, today);
  const doseLog = { ...merged.doseLog };
  const skippedDoseLog = { ...merged.skippedDoseLog };
  const doseLedger = { ...merged.doseLedger };
  // Times the file schedule no longer has stay on record.
  for (const date of datesOf(device)) {
    const old = doseEntriesOn(device, date).filter((e) => !keys.includes(doseKeyOf(e)));
    if (old.length) doseLog[date] = [...new Set([...doseEntriesOn(merged, date), ...old])];
    const skipped = (device.skippedDoseLog?.[date] ?? []).filter((k) => !keys.includes(k));
    if (skipped.length) skippedDoseLog[date] = [...new Set([...(skippedDoseLog[date] ?? []), ...skipped])];
  }
  for (const [id, entry] of Object.entries(device.doseLedger ?? {})) doseLedger[id] ??= entry;
  const takenDates = [...new Set([...(merged.takenDates ?? []), ...(device.takenDates ?? []).filter((d) => d < today)])];
  return {
    ...merged,
    doseLog,
    takenDates: takenDates.sort(),
    ...(Object.keys(skippedDoseLog).length && { skippedDoseLog }),
    ...(Object.keys(doseLedger).length && { doseLedger }),
  };
}

/** Doses taken today under a time the new schedule lacks, so they cannot tick a new dose. */
export function unmatchedDosesToday(meds: MedicationItem[], today: string): number {
  return meds.reduce((sum, med) => {
    const keys = medDoseKeys(med);
    if (keys.length === 1) return sum;
    return sum + doseEntriesOn(med, today).filter((e) => !keys.includes(doseKeyOf(e))).length;
  }, 0);
}
