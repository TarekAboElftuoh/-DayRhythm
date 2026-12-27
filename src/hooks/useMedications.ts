import { useCallback, useEffect, useRef } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  DEFAULT_MEDICATIONS,
  sanitizeMedicationId,
  sanitizeMedicationItem,
} from '../firebase';
import { sanitizeMedicationSize } from '../firebase/medSanitizers';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { computeMedicationDaysLeft } from '../engines/lifeRhythmEngine';
import {
  broadcastAlertDismiss,
  dismissActiveAlarmInCloud,
} from '../services/cloudStateService';
import type {
  MedicationActionProposal,
  MedicationExecutionResult,
  MedicationFastingPolicy,
  MedicationItem,
} from '../types/dayrhythm';

import { loadDeletedMedicationIds, loadMedicationsUpdatedAt, loadSavedMedications, MEDS_DELETED_IDS_STORAGE_KEY, MEDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY } from './medications/storage';
import { useMedicationDoseActions } from './medications/doseActions';
import { useMedicationProposalExecutor } from './medications/proposalHandler';
import { applyRefill } from './medications/doseMath';
import type { MedDayContext } from '../engines/rhythm/medDayContext';
import { sendEntityDiff } from '../services/spircClient';
import { MAX_TOMBSTONES } from '../utils/entityTombstones';
export { MEDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY, MEDS_DELETED_IDS_STORAGE_KEY, loadDeletedMedicationIds, loadMedicationsUpdatedAt, loadSavedMedications };
export interface UseMedicationActionsOptions {
  medications: MedicationItem[];
  setMedications: Dispatch<SetStateAction<MedicationItem[]>>;
  activeTimeZone: string;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  pushToTasksVaultImmediately: (patch: {
    medications: MedicationItem[];
    medicationsUpdatedAt?: number;
    deletedMedicationIds?: string[];
  }) => Promise<unknown> | void;
  pushFullCloudBackupImmediately: () => Promise<unknown> | void;
  getEffectiveUid: () => string;
  clientIdRef: MutableRefObject<string>;
  onMedicationConfirmedAlertCleanup: (medicationId: string, doseTime24?: string, fromRemote?: boolean, dateIso?: string) => void;
  /** Fasting and sleep rules of a date; without it no dose counts as skipped. */
  getMedDayContext?: (dateIso: string) => MedDayContext;
  triggerHapticWaveform: (pattern: 'water_cup' | 'shake_undo') => void;
}

/**
 * Encapsulates medication state mutations, stock tracking, 7-day adherence strip,
 * proactive low-stock alerts, and cloud/local persistence.
 */
export function useMedicationActions({
  medications,
  setMedications,
  activeTimeZone,
  showToast,
  pushToTasksVaultImmediately,
  pushFullCloudBackupImmediately,
  getEffectiveUid,
  clientIdRef,
  onMedicationConfirmedAlertCleanup,
  getMedDayContext,
  triggerHapticWaveform,
}: UseMedicationActionsOptions) {
  const lowStockProactiveNotifiedKeyRef = useRef<string>('');

  const persistAndSyncMedications = useCallback(
    (next: MedicationItem[], newlyDeletedIds?: string[]) => {
      const nowMs = Date.now();
      const mergedDeletedIds = Array.from(
        new Set([...loadDeletedMedicationIds(), ...(newlyDeletedIds ?? [])])
      ).slice(-MAX_TOMBSTONES);
      let prevMeds: MedicationItem[] = [];
      try {
        const rawPrev = localStorage.getItem(MEDS_STORAGE_KEY);
        const parsedPrev = rawPrev ? JSON.parse(rawPrev) : [];
        if (Array.isArray(parsedPrev)) prevMeds = parsedPrev as MedicationItem[];
      } catch {
        // ignore
      }
      const prevById = new Map(prevMeds.map((m) => [m.id, JSON.stringify(m)] as const));
      const stamped = next.map((m) => (prevById.get(m.id) !== JSON.stringify(m) ? { ...m, editedAtMs: nowMs } : m));
      sendEntityDiff('med', prevMeds, stamped, (m) => m.id);
      try {
        localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify(stamped));
        localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(nowMs));
        localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(mergedDeletedIds));
      } catch {
        // ignore storage errors
      }
      void pushToTasksVaultImmediately({
        medications: stamped,
        medicationsUpdatedAt: nowMs,
        deletedMedicationIds: mergedDeletedIds,
      });
      void pushFullCloudBackupImmediately();
    },
    [pushToTasksVaultImmediately, pushFullCloudBackupImmediately]
  );

  // Proactive 3-Day Low-Stock Medication Reminder (notifies once per day when any tracked medication is <= 3 days left)
  useEffect(() => {
    if (medications.length === 0) return;
    const todayIso = getDateIsoInTimeZone(activeTimeZone);
    const lowMeds = medications.filter((m) => {
      if (typeof m.remainingDoses !== 'number' || m.remainingDoses < 0) return false;
      const dosesPerScheduledDay = Math.max(
        1,
        m.times24 && m.times24.length > 0 ? m.times24.length : 1
      );
      const daysPerWeek = m.daysOfWeek && m.daysOfWeek.length > 0 ? m.daysOfWeek.length : 7;
      const dailyRate = Math.max(0.14, (dosesPerScheduledDay * daysPerWeek) / 7);
      const alertLeadDays = Math.max(1, Math.min(14, m.refillAlertDays ?? 3));
      return m.remainingDoses / dailyRate <= alertLeadDays;
    });

    if (lowMeds.length === 0) return;
    const dedupKey = `${todayIso}:${lowMeds.map((m) => `${m.id}=${m.remainingDoses}`).join(',')}`;
    if (lowStockProactiveNotifiedKeyRef.current === dedupKey) return;
    lowStockProactiveNotifiedKeyRef.current = dedupKey;

    const namesSummary = lowMeds
      .slice(0, 2)
      .map((m) => `«${m.name}» (${m.remainingDoses} جرعة)`)
      .join(' و');
    const extraCount = lowMeds.length > 2 ? ` +${lowMeds.length - 2}` : '';

    showToast(
      `💊 مخزون ${namesSummary}${extraCount} ينتهي خلال 3 أيام`
    );
  }, [activeTimeZone, medications, showToast]);


  const { handleToggleMedication, handleToggleMedicationDate } = useMedicationDoseActions({
    activeTimeZone, medications, setMedications, persistAndSyncMedications, getMedDayContext,
    getEffectiveUid, clientIdRef, onMedicationConfirmedAlertCleanup,
    triggerHapticWaveform, showToast,
  });

  const handleRefillMedication = useCallback(
    (id: string, newDoses: number, refillAlertDays?: number, mode: 'set' | 'add' = 'set') => {
      const target = medications.find((m) => m.id === id);
      if (!target) return;

      const nextAlertDays =
        typeof refillAlertDays === 'number'
          ? Math.max(1, Math.min(14, Math.round(refillAlertDays)))
          : target.refillAlertDays ?? 3;
      // Refill the live item, so a dose logged a moment ago is never overwritten.
      const refill = (m: MedicationItem) =>
        sanitizeMedicationItem({ ...applyRefill(m, newDoses, mode), refillAlertDays: nextAlertDays });

      setMedications((prev) => {
        const next = prev.map((m) => (m.id === id ? refill(m) : m));
        persistAndSyncMedications(next);
        return next;
      });
      showToast(`💊 تم تحديث مخزون «${target.name}» إلى ${refill(target).remainingDoses} جرعة`);
    },
    [medications, persistAndSyncMedications, setMedications, showToast]
  );

  const handleAddMedication = useCallback(
    (input: {
      name: string;
      time24?: string;
      times24?: string[];
      doseAnchors?: MedicationItem['doseAnchors'];
      daysOfWeek?: number[];
      fastingPolicy?: MedicationFastingPolicy;
      doseNote?: string;
      calendarEventId?: string;
      courseEndDate?: string;
      courseEndSource?: 'user' | 'gemini';
      remainingDoses?: number;
      totalDoses?: number;
      packSize?: number;
      stripSize?: number; refillAlertDays?: number; minimumDoseIntervalMinutes?: number | null;
    }) => {
      const cleanTimes =
        input.times24 && input.times24.length > 0
          ? input.times24
          : input.time24
            ? [input.time24]
            : [];
      const rem =
        typeof input.remainingDoses === 'number' && input.remainingDoses >= 0
          ? input.remainingDoses
          : -1;
      const tot =
        typeof input.totalDoses === 'number' && input.totalDoses >= 0
          ? input.totalDoses
          : rem;
      const med = sanitizeMedicationItem({
        id: sanitizeMedicationId(`med_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`),
        name: input.name,
        time24: cleanTimes[0] ?? '',
        times24: cleanTimes,
        doseAnchors: input.doseAnchors,
        daysOfWeek: input.daysOfWeek ?? [],
        fastingPolicy: input.fastingPolicy ?? 'auto-nearest',
        doseNote: input.doseNote ?? '',
        takenDateKey: '',
        takenDosesToday: [],
        takenDates: [],
        calendarEventId: input.calendarEventId ?? '',
        // The form's unsourced date is only a guess from the stock, not a course end.
        courseEndDate: input.courseEndSource ? input.courseEndDate ?? '' : '',
        courseEndSource: input.courseEndSource,
        remainingDoses: rem,
        totalDoses: tot,
        packSize: sanitizeMedicationSize(input.packSize, 500) ?? (tot > 0 ? tot : undefined),
        stripSize: sanitizeMedicationSize(input.stripSize, 100),
        createdDate: getDateIsoInTimeZone(activeTimeZone),
        refillAlertDays:
          typeof input.refillAlertDays === 'number'
            ? Math.max(1, Math.min(14, Math.round(input.refillAlertDays)))
            : 3,
        ...(input.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: input.minimumDoseIntervalMinutes } : {}),
      });

      setMedications((prev) => {
        const next = [...prev, med];
        persistAndSyncMedications(next);
        return next;
      });
      showToast(`💊 تمت إضافة «${med.name}»`);
      return med;
    },
    [activeTimeZone, persistAndSyncMedications, setMedications, showToast]
  );

  const handleDeleteMedication = useCallback(
    (id: string) => {
      setMedications((prev) => {
        const next = prev.filter((m) => m.id !== id);
        persistAndSyncMedications(next, [id]);
        return next;
      });
      showToast('تم حذف العلاج من القائمة اليومية', 'success');
    },
    [persistAndSyncMedications, setMedications, showToast]
  );


  const handleExecuteMedicationActions = useMedicationProposalExecutor({
    activeTimeZone, getMedDayContext, setMedications, persistAndSyncMedications, showToast,
    getEffectiveUid, clientIdRef, onMedicationConfirmedAlertCleanup,
  });

  return {
    handleToggleMedication,
    handleToggleMedicationDate,
    handleRefillMedication,
    handleAddMedication,
    handleDeleteMedication,
    handleExecuteMedicationActions,
  };
}

