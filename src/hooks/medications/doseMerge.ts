/** Two devices' copies of the medication list, merged dose by dose so neither side's log is lost. */
import { DOSE_LOG_DAYS, doseEntriesOn, doseKeyOf, medDoseKeys } from '../../engines/rhythm/medDayContext';
import { addDaysIso } from '../../engines/schedule/travelPause';
import type { MedicationItem } from '../../types/dayrhythm';
import { applyDose } from './doseMath';

type DoseState = 'taken' | 'skipped' | 'none';

function stateOf(med: MedicationItem, dateIso: string, key: string): DoseState {
  if (med.skippedDoseLog?.[dateIso]?.includes(key)) return 'skipped';
  const logged = doseEntriesOn(med, dateIso).map(doseKeyOf);
  return (medDoseKeys(med).length === 1 ? logged.length > 0 : logged.includes(key)) ? 'taken' : 'none';
}

function datesOf(med: MedicationItem): string[] {
  return [
    ...Object.keys(med.doseLog ?? {}), ...Object.keys(med.skippedDoseLog ?? {}), ...(med.takenDates ?? []),
    ...Object.keys(med.doseStamps ?? {}).map((k) => k.split('|')[0]),
  ];
}

/** `base` owns the schedule and settings; `other` contributes dose states that are newer or missing. */
export function mergeMedDoses(base: MedicationItem, other: MedicationItem, todayIso: string): MedicationItem {
  const cutoff = addDaysIso(todayIso, -(DOSE_LOG_DAYS - 1));
  let out = base;
  for (const dateIso of new Set([...datesOf(base), ...datesOf(other)])) {
    if (!dateIso || dateIso < cutoff) continue;
    for (const doseKey of medDoseKeys(base)) {
      const id = `${dateIso}|${doseKey}`;
      const mine = stateOf(out, dateIso, doseKey);
      const theirs = stateOf(other, dateIso, doseKey);
      if (mine === theirs) continue;
      const mineMs = base.doseStamps?.[id] ?? 0;
      const theirsMs = other.doseStamps?.[id] ?? 0;
      // Stamped edits: the latest wins (so an undo stays undone). Unstamped: a logged dose survives.
      const useTheirs = mineMs || theirsMs ? theirsMs > mineMs : theirs === 'taken' || mine === 'none';
      if (!useTheirs) continue;
      const change = {
        dateIso, todayIso, doseKey,
        takenAtMs: Object.values(other.doseLedger ?? {})
          .find((e) => e.dateKey === dateIso && e.doseKey === doseKey)?.takenAtMs ?? (theirsMs || Date.parse(dateIso)),
      };
      if (mine !== 'none') out = applyDose(out, { ...change, action: 'undo' });
      if (theirs !== 'none') out = applyDose(out, { ...change, action: theirs === 'taken' ? 'take' : 'skip' });
    }
  }
  const doseStamps: Record<string, number> = {};
  for (const [id, ms] of [...Object.entries(base.doseStamps ?? {}), ...Object.entries(other.doseStamps ?? {})]) {
    if (id >= cutoff) doseStamps[id] = Math.max(ms, doseStamps[id] ?? 0);
  }
  return Object.keys(doseStamps).length ? { ...out, doseStamps } : out;
}

/** True when `merged` holds a dose state that `seen` (the other device's copy) does not. */
export function hasUnseenDoses(merged: MedicationItem, seen: MedicationItem): boolean {
  return datesOf(merged).some((dateIso) =>
    medDoseKeys(merged).some((key) => stateOf(merged, dateIso, key) !== stateOf(seen, dateIso, key)));
}
