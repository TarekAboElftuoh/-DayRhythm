import { useCallback, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import { formatMinutes12h, getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../../engines/prayerEngine';
import { computeMedicationDaysLeft } from '../../engines/lifeRhythmEngine';
import { isDoseTakenOn, medDoseKeys, skippedDoseKeys, type MedDayContext } from '../../engines/rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs, isDoseBeforeEarliestSafe } from '../../engines/rhythm/medicationSafety';
import { dismissActiveAlarmInCloud } from '../../services/cloudStateService';
import type { MedicationItem } from '../../types/dayrhythm';
import { applyDose, confirmDateFor, isDayComplete, lastTakenDoseKey, pickDoseKey, toggleDay } from './doseMath';

/** A second tap on the same control within this time is the same tap. */
const DOUBLE_TAP_MS = 400;

export interface ToggleMedicationOptions {
  fromRemote?: boolean;
  /** Confirm only: never un-takes a logged dose. */
  ensureTaken?: boolean;
  /** The alarm's own day. */
  dateIso?: string;
  /** When the action happened, for queued native actions that carry no date. */
  atMs?: number;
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
      medsRef.current = medsRef.current.map((m) => (m.id === id ? change(m) : m));
      setMedications((prev) => {
        const next = prev.map((m) => (m.id === id ? change(m) : m));
        persistAndSyncMedications(next);
        return next;
      });
    },
    [persistAndSyncMedications, setMedications]
  );

  const handleToggleMedication = useCallback(
    (id: string, doseTime24?: string, options?: ToggleMedicationOptions) => {
      const target = medsRef.current.find((m) => m.id === id);
      if (!target) return;

      const at = options?.atMs ? new Date(options.atMs) : new Date();
      const todayIso = getDateIsoInTimeZone(activeTimeZone);
      const atIso = getDateIsoInTimeZone(activeTimeZone, at);
      const nowMin = getNowMinutesInTimeZone(activeTimeZone, at);
      const ensureTaken = Boolean(options?.ensureTaken || options?.fromRemote);
      const keys = medDoseKeys(target);
      const isMulti = keys.length > 1;
      const namedKey = isMulti ? (doseTime24 && keys.includes(doseTime24) ? doseTime24 : undefined) : keys[0];
      if (options?.fromRemote && !namedKey) {
        // No dose named: the medication list itself syncs the log, so only the alert closes.
        onMedicationConfirmedAlertCleanup(id, doseTime24, true);
        return;
      }

      const ownDate = options?.dateIso && options.dateIso <= todayIso ? options.dateIso : undefined;
      const dateIso = ownDate ?? (ensureTaken ? confirmDateFor(target, namedKey, atIso, nowMin) : todayIso);
      // Confirming a real alarm always logs; a plain tap respects the fasting skip.
      const skippedKeys = ensureTaken ? [] : skippedDoseKeys(target, getMedDayContext?.(dateIso));
      const tapKey = `${id}|${dateIso}|${doseTime24 ?? ''}`;
      if ((!ensureTaken || !namedKey) && isDoubleTap(tapKey)) return;

      const dueMin = dateIso < atIso ? 1439 : nowMin;
      const openKey = namedKey ?? pickDoseKey(target, dateIso, dueMin, skippedKeys);
      const doseKey = openKey ?? lastTakenDoseKey(target, dateIso);
      const isTaken = Boolean(doseKey) && isDoseTakenOn(target, dateIso, doseKey);
      const alertDose = isMulti ? doseKey : undefined;
      if (ensureTaken && (isTaken || !doseKey)) {
        onMedicationConfirmedAlertCleanup(id, alertDose, true);
        return;
      }
      if (!doseKey || (!isTaken && skippedKeys.includes(doseKey))) {
        showToast(`«${target.name}» متخطاة اليوم بسبب الصيام`, 'info');
        return;
      }

      const action = isTaken ? ('undo' as const) : ('take' as const);
      const takenAtMs = at.getTime();
      const earliestSafeAtMs = action === 'take' ? computeEarliestSafeDoseAtMs({ med: target }) : undefined;
      const isEarlyDose = action === 'take' && !options?.fromRemote && isDoseBeforeEarliestSafe(takenAtMs, earliestSafeAtMs);
      const change = (m: MedicationItem) => applyDose(m, { dateIso, todayIso, doseKey, action, takenAtMs, skippedKeys });
      const updated = change(target);

      // Un-taking must not dismiss any alert anywhere.
      if (action === 'take') {
        onMedicationConfirmedAlertCleanup(id, alertDose, Boolean(options?.fromRemote), dateIso);
        const effectiveUid = options?.fromRemote ? '' : getEffectiveUid();
        if (effectiveUid) {
          void dismissActiveAlarmInCloud(effectiveUid, id, clientIdRef.current, { medicationId: id, doseTime24: alertDose });
        }
      }
      commit(id, change);

      const remaining = typeof updated.remainingDoses === 'number' ? updated.remainingDoses : -1;
      const daysLeft = computeMedicationDaysLeft(remaining, keys.length, target.daysOfWeek);
      const alertLeadDays = Math.max(1, Math.min(14, target.refillAlertDays ?? 3));
      if (isEarlyDose && earliestSafeAtMs !== undefined) {
        const safeTime = formatMinutes12h(getNowMinutesInTimeZone(activeTimeZone, new Date(earliestSafeAtMs)), 'ar');
        showToast(`⚠️ تم تسجيل «${target.name}» مبكراً عن الفاصل الآمن (أقرب وقت آمن: ${safeTime})`, 'warning');
      } else if (action === 'take' && remaining >= 0 && daysLeft <= alertLeadDays) {
        const roundedDays = Math.ceil(daysLeft);
        showToast(
          remaining === 0
            ? `⚠️ نفدت جرعات «${target.name}» — حان وقت شراء عبوة جديدة`
            : `💊 تنبيه مخزون: متبقٍ ${remaining} جرعة من «${target.name}» (تكفي ~${roundedDays} ${roundedDays === 1 ? 'يوم' : 'أيام'}) — جهّز شراء جرعات جديدة`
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
