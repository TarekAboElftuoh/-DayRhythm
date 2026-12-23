import { useCallback } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { sanitizeMedicationId, sanitizeMedicationItem, sanitizeMedicationSize } from '../../firebase/medSanitizers';
import { formatMinutes12h, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { isDoseTakenOn, medDoseKeys, skippedDoseKeys, type MedDayContext } from '../../engines/rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs, isDoseBeforeEarliestSafe } from '../../engines/rhythm/medicationSafety';
import { dismissActiveAlarmInCloud } from '../../services/cloudStateService';
import type { MedicationActionProposal, MedicationExecutionResult, MedicationItem } from '../../types/dayrhythm';
import { applyDose, mergeCourseEnd, pickDoseKey } from './doseMath';
import type { useMedicationDoseActions } from './doseActions';

type DoseCleanup = Pick<
  Parameters<typeof useMedicationDoseActions>[0],
  'getEffectiveUid' | 'clientIdRef' | 'onMedicationConfirmedAlertCleanup'
>;

export function useMedicationProposalExecutor(params: {
  activeTimeZone: string;
  getMedDayContext?: (dateIso: string) => MedDayContext;
  setMedications: Dispatch<SetStateAction<MedicationItem[]>>;
  persistAndSyncMedications: (next: MedicationItem[], newlyDeletedIds?: string[]) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
} & DoseCleanup) {
  const {
    activeTimeZone, getMedDayContext, setMedications, persistAndSyncMedications, showToast,
    getEffectiveUid, clientIdRef, onMedicationConfirmedAlertCleanup,
  } = params;

  const handleExecuteMedicationActions = useCallback(
    async (
      medActions: MedicationActionProposal[],
      _linkedCalendarIds?: Record<string, string>
    ): Promise<MedicationExecutionResult[]> => {
      const at = new Date();
      const takenAtMs = at.getTime();
      const todayIso = getDateIsoInTimeZone(activeTimeZone, at);
      const nowMin = getNowMinutesInTimeZone(activeTimeZone, at);
      const actions = medActions.map((act) => ({
        act,
        newId: act.operation === 'add' && !act.medicationId
          ? `med_${takenAtMs.toString(36)}_${Math.random().toString(36).slice(2, 6)}`
          : act.medicationId ?? '',
      }));

      // The setter can defer or replay its updater. Run external effects once per proposal.
      const finish = await new Promise<() => MedicationExecutionResult[]>((resolve) => setMedications((prev) => {
        const results: MedicationExecutionResult[] = [];
        const removedIds: string[] = [];
        const afterSave: Array<() => void> = [];
        let next = [...prev];
        for (const { act, newId } of actions) {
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
              afterSave.push(() => showToast(`🗑️ تم حذف «${target.name}»`));
            }
          } else if (op === 'mark_taken') {
            const target = act.medicationId
              ? next.find((m) => m.id === act.medicationId)
              : next.find((m) => m.name.includes(act.name.trim()));
            if (target) {
              // Only the named doses; with none named, the one dose that is due.
              const keys = medDoseKeys(target);
              const skippedKeys = skippedDoseKeys(target, getMedDayContext?.(todayIso));
              const due = actTimes ? undefined : pickDoseKey(target, todayIso, nowMin, skippedKeys);
              const doseKeys = actTimes?.filter((time) => keys.includes(time)) ?? (due ? [due] : []);
              let updated = target;
              for (const doseKey of doseKeys) {
                if (skippedKeys.includes(doseKey) || isDoseTakenOn(updated, todayIso, doseKey)) continue;
                const earliestSafeAtMs = computeEarliestSafeDoseAtMs({ med: updated });
                const logged = applyDose(updated, { dateIso: todayIso, todayIso, doseKey, action: 'take', takenAtMs, skippedKeys });
                if (logged === updated) continue;
                updated = logged;
                const alertDose = keys.length > 1 ? doseKey : undefined;
                afterSave.push(() => {
                  onMedicationConfirmedAlertCleanup(target.id, alertDose, false, todayIso);
                  const uid = getEffectiveUid();
                  if (uid) {
                    void dismissActiveAlarmInCloud(uid, target.id, clientIdRef.current, { medicationId: target.id, doseTime24: alertDose });
                  }
                  if (earliestSafeAtMs !== undefined && isDoseBeforeEarliestSafe(takenAtMs, earliestSafeAtMs)) {
                    const safeTime = formatMinutes12h(getNowMinutesInTimeZone(activeTimeZone, new Date(earliestSafeAtMs)), 'ar');
                    showToast(`⚠️ تم تسجيل «${target.name}» قبل الوقت الآمن (${safeTime})`, 'warning');
                  }
                });
              }
              if (updated !== target) {
                next = next.map((m) => (m.id === target.id ? updated : m));
                results.push({ name: target.name, operation: 'mark_taken', status: 'taken', id: target.id });
              }
            }
          } else if (op === 'update') {
            const target = act.medicationId
              ? next.find((m) => m.id === act.medicationId)
              : next.find((m) => m.name.trim() === act.name.trim());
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
                id: sanitizeMedicationId(newId),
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
        if (results.length === 0) {
          resolve(() => results);
          return prev;
        }
        resolve(() => {
          persistAndSyncMedications(next, removedIds.length > 0 ? removedIds : undefined);
          for (const effect of afterSave) effect();
          return results;
        });
        return next;
      }));

      return finish();
    },
    [
      activeTimeZone, getMedDayContext, persistAndSyncMedications, setMedications, showToast,
      getEffectiveUid, clientIdRef, onMedicationConfirmedAlertCleanup,
    ]
  );
  return handleExecuteMedicationActions;
}
