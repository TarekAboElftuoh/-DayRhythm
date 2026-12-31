import { hasPrayerMutation } from '../../ai/actions/day';
import { useCallback, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { formatMinutes12h, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { computeMedicationDaysLeft, medOccurrenceKey, resolveMedicationDosesForDay } from '../../engines/lifeRhythmEngine';
import { DOSE_LOG_DAYS, isMedActiveOn, isDoseTakenOn, medDoseKeys, skippedDoseKeys, type MedDayContext } from '../../engines/rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs, followUpOccurrenceKey, isDoseBeforeEarliestSafe } from '../../engines/rhythm/medicationSafety';
import { dismissActiveAlarmInCloud } from '../../services/cloudStateService';
import { addDismissedKeys } from '../../app/alarmOccurrenceGuard';
import { cancelNativeSnooze } from '../../app/nativeSnooze';
import type { MedicationItem } from '../../types/dayrhythm';
import type { MedicationActionProposal, MedicationDoseActionProposal } from '../../types/rhythm/integrations';
import { addDaysIso } from '../../engines/schedule/travelPause';
import { applyRefill, applyDose, confirmDateFor, isDayComplete, lastTakenDoseKey, pickDoseKey, toggleDay } from './doseMath';

/** A second tap on the same control within this time is the same tap. */
const DOUBLE_TAP_MS = 400;

function findDismissedDose(meds: MedicationItem[], ctx: MedDayContext, key: string) {
  for (const med of meds) {
    const dose = resolveMedicationDosesForDay(med, ctx).doses.find((d) => {
      const occurrence = medOccurrenceKey(med.id, d, ctx.dateIso);
      return key === occurrence || key === followUpOccurrenceKey(occurrence);
    });
    if (dose) return { med, time: dose.originalTime24 };
  }
}

export interface ToggleMedicationOptions {
  fromRemote?: boolean;
  action?: 'skip';
  occurrenceKey?: string;
  /** Confirm only: never un-takes a logged dose. */
  ensureTaken?: boolean;
  /** The alarm's own day. */
  dateIso?: string;
  /** When the action happened, for queued native actions that carry no date. */
  atMs?: number;
}

function changeDose(target: MedicationItem, input: Parameters<typeof applyDose>[1]) {
  const earliestSafeAtMs = input.action === 'take' ? computeEarliestSafeDoseAtMs({ med: target }) : undefined;
  return { updated: applyDose(target, input), earliestSafeAtMs };
}

export function useMedicationDoseActions(params: {
  activeTimeZone: string;
  medications: MedicationItem[];
  setMedications: Dispatch<SetStateAction<MedicationItem[]>>;
  persistAndSyncMedications: (next: MedicationItem[], newlyDeletedIds?: string[]) => void;
  getMedDayContext?: (dateIso: string) => MedDayContext;
  getEffectiveUid: () => string;
  clientIdRef: MutableRefObject<string>;
  onMedicationConfirmedAlertCleanup: (medicationId: string, doseTime24?: string, fromRemote?: boolean, dateIso?: string) => void;
  triggerHapticWaveform: (pattern: 'water_cup' | 'shake_undo') => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}) {
  const {
    activeTimeZone, medications, setMedications, persistAndSyncMedications, getMedDayContext,
    getEffectiveUid, clientIdRef, onMedicationConfirmedAlertCleanup,
    triggerHapticWaveform, showToast,
  } = params;
  // Latest list: two quick taps must not both start from the same old copy.
  const medsRef = useRef(medications);
  medsRef.current = medications;
  const lastTapRef = useRef({ key: '', atMs: 0 });
  const isDoubleTap = useCallback((key: string): boolean => {
    const nowMs = Date.now();
    const same = lastTapRef.current.key === key && nowMs - lastTapRef.current.atMs < DOUBLE_TAP_MS;
    if (!same) lastTapRef.current = { key, atMs: nowMs };
    return same;
  }, []);
  const commit = useCallback(
    (id: string, change: (med: MedicationItem) => MedicationItem) => {
      const apply = (list: MedicationItem[]) => list.map((m) => (m.id === id ? change(m) : m));
      medsRef.current = apply(medsRef.current);
      persistAndSyncMedications(medsRef.current); // first: it diffs storage, which the setter also writes
      setMedications(apply);
    },
    [persistAndSyncMedications, setMedications]
  );
  const handleToggleMedication = useCallback(
    (medId: string, requestedTime?: string, options?: ToggleMedicationOptions) => {
      const skip = options?.action === 'skip';
      // Native Stop can arrive after the card closed. Resolve its exact key against the day's doses.
      const lookupDay = skip && !medId && options.dateIso ? getMedDayContext?.(options.dateIso) : undefined;
      const dismissed = lookupDay && options?.occurrenceKey ? findDismissedDose(medsRef.current, lookupDay, options.occurrenceKey) : undefined;
      const target = dismissed?.med ?? medsRef.current.find((m) => m.id === medId);
      if (!target) return;
      const id = target.id;
      const doseTime24 = dismissed?.time ?? requestedTime;

      const at = options?.atMs ? new Date(options.atMs) : new Date();
      const todayIso = getDateIsoInTimeZone(activeTimeZone);
      const atIso = getDateIsoInTimeZone(activeTimeZone, at);
      const nowMin = getNowMinutesInTimeZone(activeTimeZone, at);
      const ensureTaken = Boolean(options?.ensureTaken || options?.fromRemote);
      const keys = medDoseKeys(target);
      const isMulti = keys.length > 1;
      const namedKey = isMulti ? (doseTime24 && keys.includes(doseTime24) ? doseTime24 : undefined) : keys[0];
      if (skip && !namedKey) return;
      if (options?.fromRemote && !namedKey) {
        // No dose named: the medication list itself syncs the log, so only the alert closes.
        onMedicationConfirmedAlertCleanup(id, doseTime24, true);
        return;
      }

      const ownDate = options?.dateIso && options.dateIso <= todayIso ? options.dateIso : undefined;
      const dateIso = ownDate ?? (ensureTaken || skip ? confirmDateFor(target, namedKey, atIso, nowMin) : todayIso);
      // A real alarm can bypass a fasting skip. A manual skip stays in effect until undone.
      const skippedKeys = ensureTaken ? [] : skippedDoseKeys(target, getMedDayContext?.(dateIso));
      const tapKey = `${id}|${dateIso}|${doseTime24 ?? ''}`;
      if (!skip && (!ensureTaken || !namedKey) && isDoubleTap(tapKey)) return;

      const dueMin = dateIso < atIso ? 1439 : nowMin;
      const openKey = namedKey ?? pickDoseKey(target, dateIso, dueMin, skippedKeys);
      const doseKey = openKey ?? lastTakenDoseKey(target, dateIso) ?? target.skippedDoseLog?.[dateIso]?.find((k) => keys.includes(k));
      const isTaken = Boolean(doseKey) && isDoseTakenOn(target, dateIso, doseKey);
      const isSkipped = Boolean(doseKey && target.skippedDoseLog?.[dateIso]?.includes(doseKey));
      const alertDose = isMulti ? doseKey : undefined;
      if (ensureTaken && (isTaken || isSkipped || !doseKey)) {
        onMedicationConfirmedAlertCleanup(id, alertDose, true);
        if (isSkipped && !options?.fromRemote) showToast(`«${target.name}» متخطاة اليوم`, 'info');
        return;
      }
      if (!doseKey || (!skip && !isTaken && !isSkipped && skippedKeys.includes(doseKey))) {
        showToast(`«${target.name}» متخطاة اليوم بسبب الصيام`, 'info');
        return;
      }
      const action = skip ? 'skip' : isTaken || isSkipped ? 'undo' : 'take';
      const takenAtMs = at.getTime();
      const input: Parameters<typeof applyDose>[1] = { dateIso, todayIso, doseKey, action, takenAtMs, skippedKeys, occurrenceKey: options?.occurrenceKey };
      const { updated, earliestSafeAtMs } = changeDose(target, input);
      const isEarlyDose = action === 'take' && !options?.fromRemote && isDoseBeforeEarliestSafe(takenAtMs, earliestSafeAtMs);
      const change = (m: MedicationItem) => applyDose(m, input);
      if (updated === target) return;
      commit(id, change);
      if (action === 'undo') {
        const native = (window as Window & { DayRhythmNative?: { forgetMedicationDose?: (key: string) => void } }).DayRhythmNative;
        native?.forgetMedicationDose?.(`${dateIso}:${id}:${doseKey}`);
      } else {
        cancelNativeSnooze(`${dateIso}:${id}:${doseKey}`);
        if (options?.occurrenceKey) addDismissedKeys([options.occurrenceKey, followUpOccurrenceKey(options.occurrenceKey)]);
        // Skip syncs with the medication list. The confirmation signal would log a taken dose remotely.
        onMedicationConfirmedAlertCleanup(id, alertDose, skip || Boolean(options?.fromRemote), dateIso);
        const effectiveUid = options?.fromRemote ? '' : getEffectiveUid();
        if (effectiveUid) void dismissActiveAlarmInCloud(effectiveUid, id, clientIdRef.current, { medicationId: id, doseTime24: alertDose });
      }
      if (skip) return;

      const remaining = typeof updated.remainingDoses === 'number' ? updated.remainingDoses : -1;
      const daysLeft = computeMedicationDaysLeft(remaining, keys.length, target.daysOfWeek);
      const alertLeadDays = Math.max(1, Math.min(14, target.refillAlertDays ?? 3));
      if (isEarlyDose && earliestSafeAtMs !== undefined) {
        const safeTime = formatMinutes12h(getNowMinutesInTimeZone(activeTimeZone, new Date(earliestSafeAtMs)), 'ar');
        showToast(`⚠️ تم تسجيل «${target.name}» قبل الوقت الآمن (${safeTime})`, 'warning');
      } else if (action === 'take' && remaining >= 0 && daysLeft <= alertLeadDays) {
        const roundedDays = Math.ceil(daysLeft);
        showToast(
          remaining === 0
            ? `⚠️ نفدت جرعات «${target.name}» — اشترِ عبوة جديدة`
            : `💊 متبقٍ ${remaining} جرعة من «${target.name}» (تكفي ~${roundedDays} ${roundedDays === 1 ? 'يوم' : 'أيام'})`
        );
      } else if (!doseTime24 && action === 'take' && isDayComplete(updated, dateIso, skippedKeys)) {
        showToast(`تم تسجيل «${target.name}» لليوم${remaining >= 0 ? ` (متبقٍ ${remaining})` : ''}`);
      }
      triggerHapticWaveform('water_cup');
    },
    [
      activeTimeZone, clientIdRef, commit, getEffectiveUid, getMedDayContext, isDoubleTap,
      onMedicationConfirmedAlertCleanup, showToast, triggerHapticWaveform,
    ]
  );
  const handleToggleMedicationDate = useCallback(
    (id: string, dateIso: string) => {
      const todayIso = getDateIsoInTimeZone(activeTimeZone);
      // Today goes dose by dose: its later doses have not happened yet.
      if (dateIso === todayIso) {
        handleToggleMedication(id);
        return;
      }
      const target = medsRef.current.find((m) => m.id === id);
      if (!target || dateIso > todayIso || isDoubleTap(`${id}|${dateIso}`)) return;
      const skippedKeys = skippedDoseKeys(target, getMedDayContext?.(dateIso));
      commit(id, (m) => toggleDay(m, { dateIso, todayIso, skippedKeys }));
      triggerHapticWaveform('water_cup');
    },
    [activeTimeZone, commit, getMedDayContext, handleToggleMedication, isDoubleTap, triggerHapticWaveform]
  );

  return { handleToggleMedication, handleToggleMedicationDate };
}

export function planDoseProposal(
  target: MedicationItem, act: MedicationActionProposal | MedicationDoseActionProposal,
  todayIso: string, at: Date, zone: string, context?: (date: string) => MedDayContext,
) {
  const alerts: { dose?: string; skip: boolean; warning?: number }[] = [];
  const unchanged = { updated: target, alerts };
  if (hasPrayerMutation(act)) return unchanged;
  if (act.operation === 'refill') {
    const packs = act.packs === undefined ? 1 : act.packs;
    if (!Number.isSafeInteger(packs) || packs < 1 || !target.packSize || target.packSize < 1) return unchanged;
    return { updated: applyRefill(target, packs * target.packSize, 'add'), alerts };
  }
  const dateIso = act.dateIso === undefined ? todayIso : act.dateIso;
  if (typeof dateIso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)
    || !Number.isFinite(Date.parse(dateIso)) || new Date(dateIso).toISOString().slice(0, 10) !== dateIso
    || dateIso > todayIso || dateIso < addDaysIso(todayIso, 1 - DOSE_LOG_DAYS)) return unchanged;
  if (!['mark_taken', 'skip_dose', 'undo_dose'].includes(act.operation)) return unchanged;
  const action = act.operation === 'undo_dose' ? 'undo' : act.operation === 'skip_dose' ? 'skip' : 'take';
  if (action !== 'undo' && !isMedActiveOn(target, dateIso)) return unchanged;
  const keys = medDoseKeys(target);
  const ctx = context?.(dateIso);
  const skippedKeys = skippedDoseKeys(target, ctx);
  const past = dateIso !== todayIso;
  if (act.operation === 'mark_taken' && act.times24 !== undefined && !Array.isArray(act.times24)) return unchanged;
  const named = act.operation === 'mark_taken' && act.times24?.length ? act.times24 : act.time24 !== undefined ? [act.time24] : [];
  const due = keys.length === 1 ? keys[0] : action === 'take' && !past
    ? pickDoseKey(target, todayIso, getNowMinutesInTimeZone(zone, at), skippedKeys) : undefined;
  const selected = named.length ? named : due ? [due] : [];
  if (!Array.isArray(selected) || selected.some(k => !keys.includes(k))) return unchanged;
  let updated = target;
  for (const doseKey of selected) {
    if (action !== 'undo' && skippedKeys.includes(doseKey)) continue;
    const takenAtMs = at.getTime();
    const dose = ctx && resolveMedicationDosesForDay(target, ctx).doses.find(d => d.originalTime24 === doseKey);
    const occurrenceKey = dose && medOccurrenceKey(target.id, dose, dateIso);
    const change = changeDose(updated, { dateIso, todayIso, doseKey, action, takenAtMs, skippedKeys, occurrenceKey });
    if (change.updated === updated) continue;
    // A backfill has no known tap time and must not cancel today's follow-up.
    updated = past && action === 'take'
      ? { ...change.updated, doseLedger: updated.doseLedger, doseFollowUp: updated.doseFollowUp } : change.updated;
    if (!past && action !== 'undo') alerts.push({
      dose: keys.length > 1 ? doseKey : undefined, skip: action === 'skip',
      warning: isDoseBeforeEarliestSafe(takenAtMs, change.earliestSafeAtMs) ? change.earliestSafeAtMs : undefined,
    });
  }
  return { updated, alerts };
}
