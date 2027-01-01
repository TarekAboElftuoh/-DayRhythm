import { isMedActiveOn, medDoseKeys, preCreationDoseKeys } from '../../engines/rhythm/medDayContext';
import { addDaysIso } from '../../engines/schedule/travelPause';
import { isDayComplete } from '../../hooks/medications/doseMath';
import type { MedicationItem } from '../../types/dayrhythm';
import { countDosesTakenOnDate } from '../../engines/rhythm/medicationSafety';

export interface AdherenceDay { dateIso: string; taken: number; scheduled: number }

/** Last 14 days of taken vs due doses. Days outside a course and skipped doses are not due. */
export function adherence14(medications: readonly MedicationItem[], todayIso: string) {
  const days = Array.from({ length: 14 }, (_, i): AdherenceDay => {
    const dateIso = addDaysIso(todayIso, i - 13);
    let taken = 0;
    let scheduled = 0;
    for (const med of medications) {
      const logged = countDosesTakenOnDate(med, dateIso);
      const keys = medDoseKeys(med);
      const skippedKeys = [...new Set([...(med.skippedDoseLog?.[dateIso] ?? []), ...preCreationDoseKeys(med, dateIso)])];
      const skipped = skippedKeys.filter((k) => keys.includes(k)).length;
      const due = isMedActiveOn(med, dateIso) ? keys.length - skipped : 0;
      // A day finished under an older schedule stays finished.
      const finished = isDayComplete(med, dateIso, skippedKeys);
      const asked = finished ? logged : Math.max(due, logged);
      scheduled += asked;
      taken += logged;
    }
    return { dateIso, taken, scheduled };
  });
  const first = days.findIndex((d) => d.taken > 0);
  const active = first < 0 ? [] : days.slice(first);
  const taken = active.reduce((sum, d) => sum + d.taken, 0);
  const scheduled = active.reduce((sum, d) => sum + d.scheduled, 0);
  return { days, tracked: active.length, percent: scheduled > 0 ? Math.min(100, Math.round((taken / scheduled) * 100)) : 0 };
}
