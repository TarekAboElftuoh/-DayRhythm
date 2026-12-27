/** After the first cloud load: what this device holds that the account does not yet. */
import type { UserSettingsPayload } from '../services/cloudState/types';
import { loadSpecialFastDecisions } from '../utils/specialFastDecisions';
import { completedCloudCleanup, todayStamp } from '../utils/completedStore';
import { loadSavedCreativeActivities, loadSavedHabits, loadSavedMemories } from '../utils/appHelpers/storage';
import { readStoredSunlight } from './sunlightStore';
import { loadSavedMedications, medSyncFields } from '../hooks/medications/storage';
import { sanitizeAppSyncSettings } from '../firebase/typesAndDefaults';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import { LANGUAGE_STORAGE_KEY } from '../utils/localOnlyPrefs';
import { CAPSULE_PREFS_STORAGE_KEY } from '../utils/appHelpers/storage';
import { SHOW_SYSTEM_EVENTS_STORAGE_KEY, TIMELINE_VIEW_STORAGE_KEY } from '../components/timeline/useTimelineViewMode';
import { normalizeCapsuleSoundKey } from '../components/pip/types';
import { SURFACE_THEME_STORAGE_KEY } from './coreStorage';

export const ACCOUNT_UID_STORAGE_KEY = 'dayrhythm_account_uid_v1';

function seedAccountUiPrefs(cloud: Partial<UserSettingsPayload>, patch: Partial<UserSettingsPayload>): void {
  try {
    if (cloud.surfaceTheme === undefined) {
      const savedTheme = localStorage.getItem(SURFACE_THEME_STORAGE_KEY);
      if (savedTheme === 'amoled' || savedTheme === 'obsidian') patch.surfaceTheme = savedTheme;
    }

    const appSeed: Record<string, unknown> = {};
    if (cloud.appSettings?.language === undefined) {
      const savedLang = localStorage.getItem(LANGUAGE_STORAGE_KEY);
      if (savedLang === 'ar' || savedLang === 'en') appSeed.language = savedLang;
    }
    if (cloud.appSettings?.sunMode === undefined) {
      const savedSun = localStorage.getItem('dayrhythm_sun_mode_v1');
      if (savedSun === '1' || savedSun === '0') appSeed.sunMode = savedSun === '1';
    }
    if (Object.keys(appSeed).length > 0) {
      const mergedApp = sanitizeAppSyncSettings({ ...(cloud.appSettings ?? {}), ...appSeed });
      if (mergedApp) patch.appSettings = mergedApp;
    }

    const uiSeed: Record<string, unknown> = {};
    if (cloud.uiPrefs?.timelineView === undefined) {
      const savedView = localStorage.getItem(TIMELINE_VIEW_STORAGE_KEY);
      if (savedView === 'grid' || savedView === 'list') uiSeed.timelineView = savedView;
    }
    if (cloud.uiPrefs?.showSystemEvents === undefined) {
      const savedSys = localStorage.getItem(SHOW_SYSTEM_EVENTS_STORAGE_KEY);
      if (savedSys === 'true' || savedSys === 'false') uiSeed.showSystemEvents = savedSys === 'true';
    }
    if (cloud.uiPrefs?.capsuleSoundKey === undefined) {
      const rawCaps = localStorage.getItem(CAPSULE_PREFS_STORAGE_KEY);
      if (rawCaps) {
        const parsed = JSON.parse(rawCaps) as { soundKey?: unknown };
        if (typeof parsed?.soundKey === 'string' && parsed.soundKey.trim()) {
          uiSeed.capsuleSoundKey = normalizeCapsuleSoundKey(parsed.soundKey);
        }
      }
    }
    if (Object.keys(uiSeed).length > 0) {
      const mergedUi = sanitizeUiPrefs({ ...(cloud.uiPrefs ?? {}), ...uiSeed });
      if (mergedUi) patch.uiPrefs = mergedUi;
    }
  } catch { /* ignore */ }
}

export function accountSeedPatch(
  cloud: Partial<UserSettingsPayload>,
  todayIso = todayStamp(),
  accountUid?: string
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

  let storedUid: string | null = null;
  try { storedUid = localStorage.getItem(ACCOUNT_UID_STORAGE_KEY); } catch { /* ignore */ }
  if (accountUid && (storedUid === accountUid || storedUid === null)) {
    seedAccountUiPrefs(cloud, patch);
  }

  return { patch, expiredCompleted: completedCloudCleanup(cloud.completedOverrides, todayIso) };
}
