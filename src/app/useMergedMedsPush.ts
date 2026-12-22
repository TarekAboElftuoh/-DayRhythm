import { useEffect, useRef } from 'react';
import { MEDS_MERGED_EVENT } from './applyRemoteMeds';
import { loadDeletedMedicationIds, loadMedicationsUpdatedAt, loadSavedMedications } from '../hooks/medications/storage';
import { HABITS_MERGED_EVENT } from './applyRemoteHabits';
import { loadSavedHabits } from '../utils/appHelpers/storage';
import { habitSyncFields } from '../utils/deletedHabits';
import type { UserSettingsPayload } from '../services/cloudState/types';

const currentMedFields = () => ({
  medications: loadSavedMedications(),
  medicationsUpdatedAt: loadMedicationsUpdatedAt(),
  deletedMedicationIds: loadDeletedMedicationIds(),
});

const currentHabitFields = () => ({ habits: loadSavedHabits(), ...habitSyncFields(true) });

/** A patch queued before the merge must not put an old list back. */
export function refreshQueuedMeds(patch: Partial<UserSettingsPayload>): Partial<UserSettingsPayload> {
  return {
    ...patch,
    ...('medications' in patch && currentMedFields()),
    ...('habits' in patch && currentHabitFields()),
  } as Partial<UserSettingsPayload>;
}

/** A dose or habit merge produced a list the cloud does not have yet: send it back. */
export function useMergedMedsPush(save: (patch: Partial<UserSettingsPayload>) => Promise<void>): void {
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const push = () => void saveRef.current(currentMedFields() as Partial<UserSettingsPayload>);
    const pushHabits = () => void saveRef.current(currentHabitFields() as Partial<UserSettingsPayload>);
    window.addEventListener(MEDS_MERGED_EVENT, push);
    window.addEventListener(HABITS_MERGED_EVENT, pushHabits);
    return () => {
      window.removeEventListener(MEDS_MERGED_EVENT, push);
      window.removeEventListener(HABITS_MERGED_EVENT, pushHabits);
    };
  }, []);
}
