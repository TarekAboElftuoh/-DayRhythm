import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { sanitizeMedicationId, sanitizeMedicationItem, sanitizeMedicationSize } from '../../firebase/medSanitizers';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { medDoseKeys, skippedDoseKeys, type MedDayContext } from '../../engines/rhythm/medDayContext';
import type { MedicationActionProposal, MedicationExecutionResult, MedicationItem } from '../../types/dayrhythm';
import { applyDose, mergeCourseEnd, pickDoseKey } from './doseMath';

export function useMedicationProposalExecutor(params: {
  activeTimeZone: string;
  getMedDayContext?: (dateIso: string) => MedDayContext;
  setMedications: Dispatch<SetStateAction<MedicationItem[]>>;
  persistAndSyncMedications: (next: MedicationItem[], newlyDeletedIds?: string[]) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}) {
  const { activeTimeZone, getMedDayContext, setMedications, persistAndSyncMedications, showToast } = params;

  const handleExecuteMedicationActions = useCallback(
    async (
      medActions: MedicationActionProposal[],
      _linkedCalendarIds?: Record<string, string>
    ): Promise<MedicationExecutionResult[]> => {
      const todayIso = getDateIsoInTimeZone(activeTimeZone);
      const results: MedicationExecutionResult[] = [];
      const removedIds: string[] = [];

      setMedications((prev) => {
        let next = [...prev];
        for (const act of medActions) {
          const op = act.operation;
          const actTimes =
            act.times24 && act.times24.length > 0
              ? act.times24
              : act.time24
                ? [act.time24]
                : undefined;

          if (op === 'remove') {
            const needle = act.name.trim().toLowerCase();
            const target =
              next.find(
                (m) =>
                  (act.medicationId && m.id === act.medicationId) ||
                  m.name.trim().toLowerCase() === needle
              ) ??
              (needle.length >= 2
                ? next.find(
                    (m) =>
                      m.name.trim().toLowerCase().includes(needle) ||
                      needle.includes(m.name.trim().toLowerCase())
                  )
                : undefined);
            if (target) {
              next = next.filter((m) => m.id !== target.id);
              removedIds.push(target.id);
              results.push({ name: target.name, operation: 'remove', status: 'removed', id: target.id });
              showToast(`🗑️ تم حذف «${target.name}» من قائمة العلاجات والمكملات`);
            }
          } else if (op === 'mark_taken') {
            const target = next.find(
              (m) =>
                (act.medicationId && m.id === act.medicationId) ||
                m.name.includes(act.name.trim())
            );
            if (target) {
              // Only the named doses; with none named, the one dose that is due.
              const skippedKeys = skippedDoseKeys(target, getMedDayContext?.(todayIso));
              const named = (actTimes ?? []).filter((t) => medDoseKeys(target).includes(t));
              const due = pickDoseKey(target, todayIso, getNowMinutesInTimeZone(activeTimeZone), skippedKeys);
              const doseKeys = named.length > 0 ? named : due ? [due] : [];
              const updated = doseKeys.reduce(
                (m, doseKey) => applyDose(m, { dateIso: todayIso, todayIso, doseKey, action: 'take', skippedKeys }),
                target
              );
              next = next.map((m) => (m.id === target.id ? updated : m));
              results.push({ name: target.name, operation: 'mark_taken', status: 'taken', id: target.id });
            }
          } else if (op === 'update') {
            const target = next.find(
              (m) =>
                (act.medicationId && m.id === act.medicationId) ||
                m.name.trim() === act.name.trim()
            );
            if (target) {
              const updated = sanitizeMedicationItem({
                ...target,
                name: act.name || target.name,
                time24: actTimes?.[0] ?? act.time24 ?? target.time24,
                times24: actTimes ?? target.times24,
                doseAnchors: act.doseAnchors ?? target.doseAnchors,
                daysOfWeek: act.daysOfWeek ?? target.daysOfWeek,
                fastingPolicy: act.fastingPolicy ?? target.fastingPolicy,
                doseNote: act.doseNote ?? target.doseNote,
                ...mergeCourseEnd(target, act.courseEndDate, act.courseEndSource ?? 'gemini'),
                remainingDoses:
                  typeof act.remainingDoses === 'number'
                    ? act.remainingDoses
                    : target.remainingDoses,
                totalDoses:
                  typeof act.totalDoses === 'number'
                    ? act.totalDoses
                    : target.totalDoses,
                packSize: sanitizeMedicationSize(act.packSize, 500) ?? target.packSize
                  ?? (act.totalDoses && act.totalDoses > 0 ? act.totalDoses : undefined),
                stripSize: sanitizeMedicationSize(act.stripSize, 100) ?? target.stripSize,
                refillAlertDays:
                  typeof act.refillAlertDays === 'number'
                    ? act.refillAlertDays
                    : target.refillAlertDays,
                ...(act.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: act.minimumDoseIntervalMinutes } : {}),
              });
              next = next.map((m) => (m.id === target.id ? updated : m));
              results.push({ name: updated.name, operation: 'update', status: 'updated', id: updated.id });
            }
          } else {
            const existing = next.find((m) => m.name.trim() === act.name.trim());
            if (existing) {
              const updated = sanitizeMedicationItem({
                ...existing,
                time24: actTimes?.[0] ?? act.time24 ?? existing.time24,
                times24: actTimes ?? existing.times24,
                doseAnchors: act.doseAnchors ?? existing.doseAnchors,
                daysOfWeek: act.daysOfWeek ?? existing.daysOfWeek,
                fastingPolicy: act.fastingPolicy ?? existing.fastingPolicy,
                doseNote: act.doseNote ?? existing.doseNote,
                calendarEventId: existing.calendarEventId,
                ...mergeCourseEnd(existing, act.courseEndDate, act.courseEndSource ?? 'gemini'),
                remainingDoses:
                  typeof act.remainingDoses === 'number'
                    ? act.remainingDoses
                    : existing.remainingDoses,
                totalDoses:
                  typeof act.totalDoses === 'number'
                    ? act.totalDoses
                    : existing.totalDoses,
                packSize: sanitizeMedicationSize(act.packSize, 500) ?? existing.packSize
                  ?? (act.totalDoses && act.totalDoses > 0 ? act.totalDoses : undefined),
                stripSize: sanitizeMedicationSize(act.stripSize, 100) ?? existing.stripSize,
                refillAlertDays:
                  typeof act.refillAlertDays === 'number'
                    ? act.refillAlertDays
                    : existing.refillAlertDays,
                ...(act.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: act.minimumDoseIntervalMinutes } : {}),
              });
              next = next.map((m) => (m.id === existing.id ? updated : m));
              results.push({ name: updated.name, operation: 'update', status: 'updated', id: updated.id });
            } else {
              const rem =
                typeof act.remainingDoses === 'number' && act.remainingDoses >= 0
                  ? act.remainingDoses
                  : -1;
              const tot =
                typeof act.totalDoses === 'number' && act.totalDoses >= 0
                  ? act.totalDoses
                  : rem;
              const created = sanitizeMedicationItem({
                id: sanitizeMedicationId(
                  act.medicationId || `med_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`
                ),
                name: act.name,
                time24: actTimes?.[0] ?? act.time24 ?? '',
                times24: actTimes ?? [],
                doseAnchors: act.doseAnchors,
                daysOfWeek: act.daysOfWeek ?? [],
                fastingPolicy: act.fastingPolicy ?? 'auto-nearest',
                doseNote: act.doseNote ?? '',
                takenDateKey: '',
                takenDosesToday: [],
                takenDates: [],
                calendarEventId: '',
                courseEndDate: act.courseEndDate ?? '',
                courseEndSource: act.courseEndDate ? act.courseEndSource ?? 'gemini' : undefined,
                remainingDoses: rem,
                totalDoses: tot,
                packSize: sanitizeMedicationSize(act.packSize, 500) ?? (tot > 0 ? tot : undefined),
                stripSize: sanitizeMedicationSize(act.stripSize, 100),
                createdDate: todayIso,
                refillAlertDays:
                  typeof act.refillAlertDays === 'number' ? act.refillAlertDays : 3,
              });
              next = [...next, created];
              results.push({ name: created.name, operation: 'add', status: 'added', id: created.id });
            }
          }
        }
        persistAndSyncMedications(next, removedIds.length > 0 ? removedIds : undefined);
        return next;
      });

      return results;
    },
    [activeTimeZone, getMedDayContext, persistAndSyncMedications, setMedications, showToast]
  );


  return handleExecuteMedicationActions;
}
