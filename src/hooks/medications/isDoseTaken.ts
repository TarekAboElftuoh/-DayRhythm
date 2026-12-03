import type { MedicationItem } from '../../types/dayrhythm';

/** True when confirming this dose (or the whole day) again would flip it back to un-taken. */
export function isDoseTaken(med: MedicationItem, todayIso: string, doseTime24?: string): boolean {
  if (med.takenDateKey !== todayIso) return false;
  const allTimes = med.times24 && med.times24.length > 0 ? med.times24 : med.time24 ? [med.time24] : [];
  if (allTimes.length <= 1) return true;
  const taken = med.takenDosesToday ?? [];
  return doseTime24 ? taken.includes(doseTime24) : allTimes.every((t) => taken.includes(t));
}
