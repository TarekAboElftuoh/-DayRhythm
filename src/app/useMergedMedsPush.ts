import { useEffect, useRef } from 'react';
import { MEDS_MERGED_EVENT } from './applyRemoteMeds';
import { loadDeletedMedicationIds, loadMedicationsUpdatedAt, loadSavedMedications } from '../hooks/medications/storage';
import type { UserSettingsPayload } from '../services/cloudState/types';

const currentMedFields = () => ({
  medications: loadSavedMedications(),
  medicationsUpdatedAt: loadMedicationsUpdatedAt(),
  deletedMedicationIds: loadDeletedMedicationIds(),
});

/** A patch queued before the merge must not put the old medication list back. */
export function refreshQueuedMeds(patch: Partial<UserSettingsPayload>): Partial<UserSettingsPayload> {
  return 'medications' in patch ? { ...patch, ...currentMedFields() } as Partial<UserSettingsPayload> : patch;
}

/** A dose merge produced a list the cloud does not have yet: send it back. */
export function useMergedMedsPush(save: (patch: Partial<UserSettingsPayload>) => Promise<void>): void {
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const push = () => void saveRef.current(currentMedFields() as Partial<UserSettingsPayload>);
    window.addEventListener(MEDS_MERGED_EVENT, push);
    return () => window.removeEventListener(MEDS_MERGED_EVENT, push);
  }, []);
}
