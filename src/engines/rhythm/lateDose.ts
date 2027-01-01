/**
 * "Before sleep" doses when the bedtime is after midnight. Such a dose belongs to the evening it closes: it rings on the
 * next civil date but is logged, skipped and confirmed under its own evening. That keeps one dose per night even when the
 * bedtime crosses midnight from one night to the next.
 */
import type { MedicationItem, TravelState } from '../../types/dayrhythm';
import { addDaysIso } from '../schedule/travelPause';
import { isMedActiveOn } from './medDayContext';
import type { ResolvedMedicationDose } from './medicationSchedule';

/** How long after midnight "this dose" still means last night's. */
const LAST_NIGHT_MIN = 360;

type NightFields = Pick<ResolvedMedicationDose, 'effectiveMin' | 'nextDay'>;

/** Minutes from the start of the dose's own date: 00:35 after tonight is 1475. */
export const doseAxisMin = (dose: NightFields): number => dose.effectiveMin + (dose.nextDay ? 1440 : 0);

/** The date a dose shown or tapped at `nowMin` belongs to: last night's, or today's. */
export function doseDateAt(
  med: MedicationItem, dose: NightFields & Pick<ResolvedMedicationDose, 'lastNightMin'>, todayIso: string, nowMin: number, travel?: TravelState,
): string {
  const until = dose.lastNightMin !== undefined ? dose.lastNightMin + LAST_NIGHT_MIN : dose.nextDay ? LAST_NIGHT_MIN : 0;
  const yesterday = addDaysIso(todayIso, -1);
  return nowMin < until && isMedActiveOn(med, yesterday, travel) ? yesterday : todayIso;
}
