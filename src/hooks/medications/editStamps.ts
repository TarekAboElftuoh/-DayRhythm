/** Marks when a medication itself was edited, so another device's older copy cannot replace the edit. */
import type { MedicationItem } from '../../types/dayrhythm';

/** Dose history merges by `doseStamps`. A logged dose must not count as an edit, or it would outrank a real one. */
function definition(med: MedicationItem): string {
  const {
    takenDosesToday: _t, takenDateKey: _k, takenDates: _d, doseLog: _l, skippedDoseLog: _s, doseLedger: _g,
    doseStamps: _p, doseFollowUp: _f, remainingDoses: _r, editedAtMs: _e, ...rest
  } = med;
  return JSON.stringify(Object.entries(rest).sort(([a], [b]) => a.localeCompare(b)));
}

const doses = (med: MedicationItem): string => JSON.stringify([med.doseLog ?? {}, med.skippedDoseLog ?? {}]);

/** `edited`: ids known to be edited, for a refill saved together with a dose. Untouched items keep their identity. */
export function stampMedEdits(
  before: readonly MedicationItem[], next: MedicationItem[], edited: readonly string[] = [], now = Date.now(),
): MedicationItem[] {
  const prior = new Map(before.map((m) => [m.id, m]));
  return next.map((med) => {
    const old = prior.get(med.id);
    if (old === med) return med;
    const stockSet = old && old.remainingDoses !== med.remainingDoses && doses(old) === doses(med);
    if (old && !stockSet && !edited.includes(med.id) && definition(old) === definition(med)) return med;
    // Past the stamp being replaced, so the edit still wins when another device's clock runs ahead.
    return { ...med, editedAtMs: Math.max(now, (old?.editedAtMs ?? 0) + 1) };
  });
}
