import { sanitizeMedicationItem, sanitizeMedicationSize } from '../../firebase/medSanitizers';
import { medDoseKeys } from '../../engines/rhythm/medDayContext';
import type { MedicationActionProposal, MedicationItem } from '../../types/dayrhythm';
import { carryTodayDoses } from './doseKeyCarry';
import { mergeCourseEnd } from './doseMath';

/** One time sent for a medication with several doses would silently delete the others. */
export const dropsOtherDoses = (med: MedicationItem | undefined, act: MedicationActionProposal): boolean =>
  Boolean(med && act.time24 && !act.times24?.length && medDoseKeys(med).length > 1);

/** A saved medication with an add/update proposal applied. Fields the proposal omits stay. */
export function editMedication(
  target: MedicationItem, act: MedicationActionProposal, times: string[] | undefined, todayIso: string,
): MedicationItem {
  const numberOr = (value: unknown, old: number | undefined) => (typeof value === 'number' ? value : old);
  const updated = sanitizeMedicationItem({
    ...target,
    name: act.name || target.name,
    time24: times?.[0] ?? act.time24 ?? target.time24,
    times24: times ?? target.times24,
    doseAnchors: act.doseAnchors ?? target.doseAnchors,
    daysOfWeek: act.daysOfWeek ?? target.daysOfWeek,
    fastingPolicy: act.fastingPolicy ?? target.fastingPolicy,
    doseNote: act.doseNote ?? target.doseNote,
    ...mergeCourseEnd(target, act.courseEndDate, act.courseEndSource ?? 'gemini'),
    remainingDoses: numberOr(act.remainingDoses, target.remainingDoses),
    totalDoses: numberOr(act.totalDoses, target.totalDoses),
    packSize: sanitizeMedicationSize(act.packSize, 500) ?? target.packSize
      ?? (act.totalDoses && act.totalDoses > 0 ? act.totalDoses : undefined),
    stripSize: sanitizeMedicationSize(act.stripSize, 100) ?? target.stripSize,
    refillAlertDays: numberOr(act.refillAlertDays, target.refillAlertDays),
    ...(act.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: act.minimumDoseIntervalMinutes } : {}),
  });
  return carryTodayDoses(target, updated, todayIso);
}
