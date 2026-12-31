import { hasPrayerMutation } from '../../ai/actions/day';
import { useCallback } from 'react';
import { matchAssistantTarget } from '../../utils/matchAssistantTarget';
import type { Dispatch, SetStateAction } from 'react';
import { sanitizeMedicationId, sanitizeMedicationItem, sanitizeMedicationSize } from '../../firebase/medSanitizers';
import { TIME_24_RE } from '../../firebase/sanitizeShared';
import { formatMinutes12h, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import type { MedDayContext } from '../../engines/rhythm/medDayContext';
import type { MedicationDoseActionProposal } from '../../types/rhythm/integrations';
import { dismissActiveAlarmInCloud } from '../../services/cloudStateService';
import type { MedicationActionProposal, MedicationExecutionResult, MedicationItem } from '../../types/dayrhythm';
import { mergeCourseEnd } from './doseMath';
import { stampMedEdits } from './editStamps';
import { planDoseProposal, type useMedicationDoseActions } from './doseActions';

type DoseCleanup = Pick<
  Parameters<typeof useMedicationDoseActions>[0],
  'getEffectiveUid' | 'clientIdRef' | 'onMedicationConfirmedAlertCleanup'
>;

export function useMedicationProposalExecutor(params: {
  activeTimeZone: string;
  getMedDayContext?: (dateIso: string) => MedDayContext;
  setMedications: Dispatch<SetStateAction<MedicationItem[]>>;
  persistAndSyncMedications: (next: MedicationItem[], newlyDeletedIds?: string[], before?: MedicationItem[]) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
} & DoseCleanup) {
  const {
    activeTimeZone, getMedDayContext, setMedications, persistAndSyncMedications, showToast,
    getEffectiveUid, clientIdRef, onMedicationConfirmedAlertCleanup,
  } = params;

  const handleExecuteMedicationActions = useCallback(
    async (
      medActions: (MedicationActionProposal | MedicationDoseActionProposal)[],
      _linkedCalendarIds?: Record<string, string>
    ): Promise<MedicationExecutionResult[]> => {
      const at = new Date();
      const takenAtMs = at.getTime();
      const todayIso = getDateIsoInTimeZone(activeTimeZone, at);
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
        const refused: string[] = [];
        const badTimes: string[] = [];
        const afterSave: Array<() => void> = [];
        let next = [...prev];
        for (const { act, newId } of actions) {
          const op = act.operation;
          if (hasPrayerMutation(act) || typeof act.name !== 'string' || !act.name.trim()) continue;
          if (op === 'mark_taken' || op === 'skip_dose' || op === 'undo_dose' || op === 'refill') {
            const matches = next.filter(m => act.medicationId ? m.id === act.medicationId : m.name.trim() === act.name.trim());
            if (matches.length !== 1) continue;
            const [target] = matches;
            const { updated, alerts } = planDoseProposal(target, act, todayIso, at, activeTimeZone, getMedDayContext);
            if (updated === target) continue;
            next = next.map(m => m === target ? updated : m);
            const status = { mark_taken: 'taken', skip_dose: 'skipped', undo_dose: 'undone', refill: 'refilled' }[op];
            results.push({ name: target.name, operation: op, status, id: target.id });
            for (const { dose, skip, warning } of alerts) afterSave.push(() => {
              onMedicationConfirmedAlertCleanup(target.id, dose, skip, todayIso);
              const uid = getEffectiveUid();
              if (uid) void dismissActiveAlarmInCloud(uid, target.id, clientIdRef.current, { medicationId: target.id, doseTime24: dose });
              if (warning !== undefined) {
                const safeTime = formatMinutes12h(getNowMinutesInTimeZone(activeTimeZone, new Date(warning)), 'ar');
                showToast(`⚠️ تم تسجيل «${target.name}» قبل الوقت الآمن (${safeTime})`, 'warning');
              }
            });
            continue;
          }
          if (act.operation !== 'add' && act.operation !== 'remove' && act.operation !== 'update') continue;
          const actTimes = act.times24?.length ? act.times24 : act.time24 ? [act.time24] : undefined;
          // The stored sanitizer drops an unreadable time, which would silently empty the dose schedule.
          if (op !== 'remove' && actTimes?.some((time) => !TIME_24_RE.test(time))) {
            badTimes.push(act.name);
            continue;
          }
          if (op === 'remove') {
            const { target } = matchAssistantTarget(next, { id: act.medicationId, title: act.name }, (m) => m.name);
            if (!target) refused.push(act.name);
            if (target) {
              next = next.filter((m) => m.id !== target.id);
              removedIds.push(target.id);
              results.push({ name: target.name, operation: 'remove', status: 'removed', id: target.id });
              afterSave.push(() => showToast(`🗑️ تم حذف «${target.name}»`));
            }
          } else if (op === 'update') {
            const { target, ambiguous } = matchAssistantTarget(
              next, { id: act.medicationId, title: act.name }, (m) => m.name, { partial: false }
            );
            // A stale id or a shared name edits nothing.
            if (!target && (act.medicationId || ambiguous)) refused.push(act.name);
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
                ...(act.minimumDoseIntervalMinutes != null ? { minimumDoseIntervalMinutes: act.minimumDoseIntervalMinutes } : {}),
              });
              next = [...next, created];
              results.push({ name: created.name, operation: 'add', status: 'added', id: created.id });
            }
          }
        }
        const reportRefused = () => {
          if (refused.length) showToast(`لم أغيّر شيئاً: «${refused.join('»، «')}» لا يطابق دواءً واحداً بوضوح`, 'error');
          if (badTimes.length) showToast(`لم أغيّر «${badTimes.join('»، «')}»: وقت الجرعة غير مفهوم`, 'error');
        };
        if (results.length === 0) {
          resolve(() => {
            reportRefused();
            return results;
          });
          return prev;
        }
        next = stampMedEdits(prev, next, results.filter((r) => r.status === 'refilled').map((r) => r.id));
        resolve(() => {
          // The setter has saved the new list by now, so the old one is passed in.
          persistAndSyncMedications(next, removedIds.length > 0 ? removedIds : undefined, prev);
          for (const effect of afterSave) effect();
          reportRefused();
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
