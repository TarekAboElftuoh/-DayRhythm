import type { AccountHydrationRef } from './accountHydration';
import { useEffect } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  CreativeActivityItem,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PersistedChatMessage,
  QuietModeType,
  SurfaceTheme,
  TravelState,
} from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { normalizeCapsuleSoundKey } from '../components/pip/types';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import type { AppSyncSettings, OnePlusDeviceSettings, SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import type { UserSettingsPayload } from '../services/cloudState/types';
import type { TasksVaultPayload } from '../types/appTypes';
import { getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import type { FullDayRhythmCloudBackup } from '../services/googleDriveStorage';
import { getSavedCloudApiUrl } from '../services/api/transport';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { loadMedicationsUpdatedAt, medSyncFields } from '../hooks/medications/storage';
import { filterDeletedHabits, habitSyncFields } from '../utils/deletedHabits';
import { readStoredQuiet } from './quietModeState';
import { canWriteDrive } from './driveWriteGate';
import { saveCoreStateSnapshot } from '../utils/appHelpers/storage';
import { RHYTHM_FIELD_GROUPS, serializeRhythmFields } from '../utils/appHelpers/misc';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { sanitizeRhythmPayload } from './sanitizers';
import { dayTaskBackupFields } from '../components/dashboard/dayTaskBus';

export interface UseAutoBackupEffectsParams {
  account: AccountHydrationRef;
  activeTimeZone: string;
  firebaseUser: User | null;
  firestoreReady: boolean;
  cloudPausedUntil: number;
  medications: MedicationItem[];
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  memories: MemoryItem[];
  dayTasks?: readonly unknown[];
  waterRemindersEnabled: boolean;
  hydrationHistory: HydrationDayLog[];
  lifeProfile: LifeProfile;
  deviceSettings: OnePlusDeviceSettings;
  quietMode: QuietModeType;
  quietUntilTs: number | null;
  adhanOverrideSilent: boolean;
  sanctuaryOverrideUntilMs: number;
  surfaceTheme: SurfaceTheme;
  phoneChargeLimitPct: number;
  smartChargeAlertEnabled: boolean;
  smartChargeKeepUntilUnplugged: boolean;
  sunMode: boolean;
  includePrayerAnchors: boolean;
  capsulePrefs: CapsulePrefs;
  selectedLogoId: string;
  travelState: TravelState;
  chatMessages: PersistedChatMessage[];
  hasHydratedGoogleDriveRef: React.MutableRefObject<boolean>;
  isSavingGoogleDriveRef: React.MutableRefObject<boolean>;
  isLoadingSettingsRef: React.MutableRefObject<boolean>;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  clientIdRef: React.MutableRefObject<string>;
  appSettingsRef: React.MutableRefObject<AppSyncSettings>;
  lastServerFieldsRef: React.MutableRefObject<Record<string, string>>;
  setGoogleDriveSynced: React.Dispatch<React.SetStateAction<boolean>>;
  setFirestoreSynced: React.Dispatch<React.SetStateAction<boolean>>;
  pushToTasksVaultImmediately: (patch?: Partial<TasksVaultPayload>) => Promise<void>;
}

export function useAutoBackupEffects(p: UseAutoBackupEffectsParams): void {
  useEffect(() => {
    if (!p.hasHydratedRemoteRef.current || p.isLoadingSettingsRef.current) return;
    const session = p.account.current;
    if (!session?.ready) return;
    const timer = window.setTimeout(async () => {
      // Checked when it fires: Drive may have been read, or have failed, since the change.
      const canWrite = () => p.hasHydratedGoogleDriveRef.current && canWriteDrive(session) && p.account.current === session;
      if (!canWrite()) return;
      const token = await getOrRefreshCalendarAccessToken();
      if (!token || !canWrite()) return;
      // The next change retries if the chunk cannot load.
      const drive = await import('../services/googleDriveStorage').catch(() => null);
      if (!drive || !canWrite()) return;
      const backup: FullDayRhythmCloudBackup & {
        schemaVersion: number;
        quietUntilTs?: number | null;
        quietModeUpdatedAt?: number;
        sanctuaryOverrideUntilMs?: number;
        travelState?: TravelState;
      } = {
        version: 1,
        schemaVersion: SCHEMA_VERSION,
        updatedAtIso: new Date().toISOString(),
        updatedAtMs: Date.now(),
        lifeProfile: p.lifeProfile,
        medications: p.medications,
        hydrationHistory: p.hydrationHistory,
        creativeActivities: p.creativeActivities,
        habits: filterDeletedHabits(p.habits),
        ...({ ...habitSyncFields(true), ...medSyncFields(p.medications.length > 0 || loadMedicationsUpdatedAt() > 0) } as Record<string, unknown>),
        memories: p.memories,
        quietMode: p.quietMode,
        quietUntilTs: p.quietUntilTs,
        quietModeUpdatedAt: (() => {
          try { return Number(localStorage.getItem('dayrhythm_quiet_mode_updated_at_v1') || 0) || Date.now(); } catch { return Date.now(); }
        })(),
        adhanOverrideSilent: p.adhanOverrideSilent,
        sanctuaryOverrideUntilMs: p.sanctuaryOverrideUntilMs,
        waterRemindersEnabled: p.waterRemindersEnabled,
        phoneChargeLimitPct: p.phoneChargeLimitPct,
        smartChargeAlertEnabled: p.smartChargeAlertEnabled,
        smartChargeKeepUntilUnplugged: p.smartChargeKeepUntilUnplugged,
        capsuleSoundKey: normalizeCapsuleSoundKey(p.capsulePrefs.soundKey),
        selectedLogoId: p.selectedLogoId,
        travelState: p.travelState,
        chatMessages: p.chatMessages.slice(-50),
        ...dayTaskBackupFields(),
      };

      if (p.isSavingGoogleDriveRef.current) return;
      p.isSavingGoogleDriveRef.current = true;
      try {
        const ok = await drive.saveToGoogleDriveAppData(token, backup);
        if (ok && p.account.current === session) p.setGoogleDriveSynced(true);
      } finally {
        p.isSavingGoogleDriveRef.current = false;
      }
    }, 60_000);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.lifeProfile, p.medications, p.hydrationHistory, p.creativeActivities, p.habits, p.memories, p.dayTasks,
    p.quietMode, p.adhanOverrideSilent, p.sanctuaryOverrideUntilMs,
    p.waterRemindersEnabled, p.phoneChargeLimitPct, p.smartChargeAlertEnabled,
    p.smartChargeKeepUntilUnplugged, p.capsulePrefs.soundKey, p.selectedLogoId, p.travelState, p.chatMessages,
  ]);

  useEffect(() => {
    saveCoreStateSnapshot({ hydrationHistory: p.hydrationHistory, deviceSettings: p.deviceSettings, lifeProfile: p.lifeProfile });

    if (!p.account.current?.ready || p.isLoadingSettingsRef.current) return;
    // Only fields with NO explicit handler push stay diff-synced (everything else is pushed by its handler).
    const quiet = readStoredQuiet();
    if (!quiet.updatedAt) return;

    const payload = {
      quietMode: p.quietMode,
      quietUntilTs: p.quietUntilTs,
      quietModeUpdatedAt: quiet.updatedAt,
      adhanOverrideSilent: p.adhanOverrideSilent,
    } as Record<string, unknown>;
    const ownedKeys = new Set(Object.keys(payload));

    const localFields = serializeRhythmFields(sanitizeRhythmPayload(payload as unknown as SyncedRhythmPayload));
    const serverFields = p.lastServerFieldsRef.current;
    const changedKeys: Array<keyof SyncedRhythmPayload> = [];
    for (const group of RHYTHM_FIELD_GROUPS) {
      if (group.some((key) => ownedKeys.has(key) && localFields[key] !== serverFields[key])) {
        changedKeys.push(...group.filter((key) => ownedKeys.has(key)));
      }
    }
    if (changedKeys.length === 0) return;

    const patch: Record<string, unknown> = {};
    const updatedFields: Record<string, string> = {};
    for (const key of changedKeys) {
      patch[key] = payload[key];
      updatedFields[key] = localFields[key];
    }

    p.lastServerFieldsRef.current = { ...p.lastServerFieldsRef.current, ...updatedFields };
    void p.pushToTasksVaultImmediately(patch as Partial<UserSettingsPayload>);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    p.activeTimeZone, p.firebaseUser?.uid, p.firestoreReady, p.hydrationHistory,
    p.quietMode, p.adhanOverrideSilent, p.surfaceTheme, p.deviceSettings, p.lifeProfile,
    p.medications, p.creativeActivities, p.habits, p.memories, p.phoneChargeLimitPct,
    p.smartChargeAlertEnabled, p.smartChargeKeepUntilUnplugged, p.waterRemindersEnabled,
    p.includePrayerAnchors, p.selectedLogoId, p.capsulePrefs.orientation,
    p.capsulePrefs.size, p.cloudPausedUntil, p.pushToTasksVaultImmediately,
  ]);
}
