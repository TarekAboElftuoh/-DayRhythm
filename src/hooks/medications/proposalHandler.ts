import { hasPrayerMutation } from '../../ai/actions/day';
import { useCallback } from 'react';
import { matchAssistantTarget } from '../../utils/matchAssistantTarget';
import type { Dispatch, SetStateAction } from 'react';
import { sanitizeMedicationId, sanitizeMedicationItem, sanitizeMedicationSize } from '../../firebase/medSanitizers';
import { TIME_24_RE } from '../../firebase/sanitizeShared';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { safeDoseTimeAr } from '../../engines/rhythm/safeDoseTime';
import type { MedDayContext } from '../../engines/rhythm/medDayContext';
import type { MedicationDoseActionProposal } from '../../types/rhythm/integrations';
import { dismissActiveAlarmInCloud } from '../../services/cloudStateService';
import type { MedicationActionProposal, MedicationExecutionResult, MedicationItem } from '../../types/dayrhythm';
import { stampMedEdits } from './editStamps';
import type { useMedicationDoseActions } from './doseActions';
import { planDoseProposal } from './planDose';
import { dropsOtherDoses, editMedication } from './proposalEdit';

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
        const partTimes: string[] = [];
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
                showToast(`⚠️ تم تسجيل «${target.name}» قبل الوقت الآمن (${safeDoseTimeAr(warning, activeTimeZone)})`, 'warning');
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
            if (target && dropsOtherDoses(target, act)) partTimes.push(target.name);
            else if (target) {
              const updated = editMedication(target, act, actTimes, todayIso);
              next = next.map((m) => (m.id === target.id ? updated : m));
              results.push({ name: updated.name, operation: 'update', status: 'updated', id: updated.id });
            }
          } else {
            const existing = next.find((m) => m.name.trim() === act.name.trim());
            if (existing && dropsOtherDoses(existing, act)) partTimes.push(existing.name);
            else if (existing) {
              const updated = editMedication(existing, { ...act, name: existing.name }, actTimes, todayIso);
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
                createdMinute: getNowMinutesInTimeZone(activeTimeZone, at),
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
          if (partTimes.length) showToast(`لم أغيّر «${partTimes.join('»، «')}»: له أكثر من جرعة، اذكر كل المواعيد`, 'error');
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
