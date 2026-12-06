/** After the first cloud load: what this device holds that the account does not yet. */
import type { UserSettingsPayload } from '../services/cloudState/types';
import { loadSpecialFastDecisions } from '../utils/specialFastDecisions';
import { completedCloudCleanup, todayStamp } from '../utils/completedStore';
import { loadSavedCreativeActivities, loadSavedHabits, loadSavedMemories } from '../utils/appHelpers/storage';
import { readStoredSunlight } from './sunlightStore';
import { loadSavedMedications, medSyncFields } from '../hooks/medications/storage';

export function accountSeedPatch(
  cloud: Partial<UserSettingsPayload>,
  todayIso = todayStamp()
): { patch: Partial<UserSettingsPayload>; expiredCompleted: string[] } {
  const patch: Partial<UserSettingsPayload> = {};
  if (!cloud.creativeActivities) {
    const activities = loadSavedCreativeActivities();
    if (activities.length) patch.creativeActivities = activities;
  }
  if (!cloud.habits) {
    const habits = loadSavedHabits();
    if (habits.length) patch.habits = habits;
  }
  if (!cloud.memories) {
    const memories = loadSavedMemories();
    if (memories.length) patch.memories = memories;
  }

  const missing = Object.entries(loadSpecialFastDecisions()).filter(([date]) => !cloud.specialFastDecisions?.[date]);
  if (missing.length > 0) patch.specialFastDecisions = Object.fromEntries(missing);

  const sun = readStoredSunlight();
  if (sun && (!cloud.sunlightSettings || sun.updatedAt > (cloud.sunlightSettingsUpdatedAt ?? 0))) {
    patch.sunlightSettings = sun.settings;
    patch.sunlightSettingsUpdatedAt = sun.updatedAt || 1;
  }

  if (!Array.isArray(cloud.medications)) {
    const localMeds = loadSavedMedications();
    if (localMeds.length > 0) {
      patch.medications = localMeds;
      const medSync = medSyncFields(true);
      if (medSync.medicationsUpdatedAt) (patch as Record<string, unknown>).medicationsUpdatedAt = medSync.medicationsUpdatedAt;
      if (medSync.deletedMedicationIds.length > 0) {
        (patch as Record<string, unknown>).deletedMedicationIds = medSync.deletedMedicationIds;
      }
    }
  }

  return { patch, expiredCompleted: completedCloudCleanup(cloud.completedOverrides, todayIso) };
}
