import { useCallback } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import {
  DEFAULT_MEDICATIONS,
  sanitizeMedicationId,
  sanitizeMedicationItem,
} from '../firebase';
import { sanitizeMedicationSize } from '../firebase/medSanitizers';
import { getDateIsoInTimeZone, getNowMinutesInTimeZone } from '../engines/prayerEngine';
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
import { stampMedEdits } from './medications/editStamps';
import type { MedDayContext } from '../engines/rhythm/medDayContext';
import { sendEntityDiff } from '../services/spircClient';
import { MAX_TOMBSTONES } from '../utils/entityTombstones';
import type { FullDayRhythmCloudBackup } from '../services/googleDriveStorage';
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
  pushFullCloudBackupImmediately: (customToken?: string, overrides?: Partial<FullDayRhythmCloudBackup>) => Promise<unknown> | void;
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

  const persistAndSyncMedications = useCallback(
    /** `before`: the list this change started from; storage may already hold the new one. */
    (next: MedicationItem[], newlyDeletedIds?: string[], before?: MedicationItem[]) => {
      const nowMs = Date.now();
      const mergedDeletedIds = Array.from(
        new Set([...loadDeletedMedicationIds(), ...(newlyDeletedIds ?? [])])
      ).slice(-MAX_TOMBSTONES);
      let prevMeds: MedicationItem[] = before ?? [];
      if (!before) try {
        const rawPrev = localStorage.getItem(MEDS_STORAGE_KEY);
        const parsedPrev = rawPrev ? JSON.parse(rawPrev) : [];
        if (Array.isArray(parsedPrev)) prevMeds = parsedPrev as MedicationItem[];
      } catch {
        // ignore
      }
      sendEntityDiff('med', prevMeds, next, (m) => m.id);
      try {
        localStorage.setItem(MEDS_STORAGE_KEY, JSON.stringify(next));
        localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, String(nowMs));
        localStorage.setItem(MEDS_DELETED_IDS_STORAGE_KEY, JSON.stringify(mergedDeletedIds));
      } catch {
        // ignore storage errors
      }
      void pushToTasksVaultImmediately({
        medications: next,
        medicationsUpdatedAt: nowMs,
        deletedMedicationIds: mergedDeletedIds,
      });
      void pushFullCloudBackupImmediately(undefined, { medications: next });
    },
    [pushToTasksVaultImmediately, pushFullCloudBackupImmediately]
  );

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
        const next = stampMedEdits(prev, prev.map((m) => (m.id === id ? refill(m) : m)));
        persistAndSyncMedications(next, undefined, prev);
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
        createdMinute: getNowMinutesInTimeZone(activeTimeZone),
        refillAlertDays:
          typeof input.refillAlertDays === 'number'
            ? Math.max(1, Math.min(14, Math.round(input.refillAlertDays)))
            : 3,
        ...(input.minimumDoseIntervalMinutes !== undefined ? { minimumDoseIntervalMinutes: input.minimumDoseIntervalMinutes } : {}),
      });

      setMedications((prev) => {
        const next = stampMedEdits(prev, [...prev, med]);
        persistAndSyncMedications(next, undefined, prev);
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
        persistAndSyncMedications(next, [id], prev);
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

