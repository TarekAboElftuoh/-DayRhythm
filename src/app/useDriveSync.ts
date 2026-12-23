import { useCallback } from 'react';
import type React from 'react';
import type {
  CreativeActivityItem,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PersistedChatMessage,
  QuietModeType,
  TravelState,
} from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { normalizeCapsuleSoundKey } from '../components/pip/types';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { getOrRefreshCalendarAccessToken } from '../services/googleCalendarAuth';
import { saveToGoogleDriveAppData, type FullDayRhythmCloudBackup } from '../services/googleDriveStorage';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { loadDeletedMedicationIds, loadMedicationsUpdatedAt } from '../hooks/medications/storage';
import { filterDeletedHabits, habitSyncFields } from '../utils/deletedHabits';
import type { HydrateDriveCtx } from './hydrateDriveBackup';
import { dayTaskBackupFields } from '../components/dashboard/dayTaskBus';

export interface UseDriveSyncParams extends HydrateDriveCtx {
  setIsSyncingGoogleDrive: React.Dispatch<React.SetStateAction<boolean>>;
  onSyncPulse?: () => void;
  lifeProfile: LifeProfile;
  medications: MedicationItem[];
  hydrationHistory: HydrationDayLog[];
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  memories: MemoryItem[];
  deviceSettings: OnePlusDeviceSettings;
  quietMode: QuietModeType;
  quietUntilTs: number | null;
  adhanOverrideSilent: boolean;
  sanctuaryOverrideUntilMs: number;
  waterRemindersEnabled: boolean;
  phoneChargeLimitPct: number;
  smartChargeAlertEnabled: boolean;
  smartChargeKeepUntilUnplugged: boolean;
  capsulePrefs: CapsulePrefs;
  selectedLogoId: string;
  travelState: TravelState;
  chatMessages: PersistedChatMessage[];
}

export function useDriveSync(p: UseDriveSyncParams) {
  const { setIsSyncingGoogleDrive, hasHydratedGoogleDriveRef, setGoogleDriveSynced, showToast, onSyncPulse } = p;

  const hydrateGoogleDriveOnce = useCallback(
    async (customToken?: string): Promise<boolean> => {
      const session = p.account?.current;
      if (p.account && !session) return false;
      const token = customToken || (await getOrRefreshCalendarAccessToken());
      if (p.account && p.account.current !== session) return false;
      if (!token) {
        hasHydratedGoogleDriveRef.current = true;
        return false;
      }
      setIsSyncingGoogleDrive(true);
      try {
        const { hydrateDriveBackup } = await import('./hydrateDriveBackup');
        return await hydrateDriveBackup(token, p);
      } catch (err) {
        console.warn('Failed hydrating Google Drive appData:', err);
        hasHydratedGoogleDriveRef.current = true;
        return false;
      } finally {
        setIsSyncingGoogleDrive(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast]
  );

  const pushFullCloudBackupImmediately = useCallback(
    async (
      customToken?: string,
      overrides?: Partial<FullDayRhythmCloudBackup> & { travelState?: TravelState }
    ): Promise<boolean> => {
      const session = p.account?.current;
      if (!session?.ready) return false;
      const token = customToken || (await getOrRefreshCalendarAccessToken());
      if (!token || p.account?.current !== session) return false;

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
        lifeProfile: overrides?.lifeProfile ?? p.lifeProfile,
        medications: overrides?.medications ?? p.medications,
        ...({
          medicationsUpdatedAt: loadMedicationsUpdatedAt() || Date.now(),
          deletedMedicationIds: loadDeletedMedicationIds(),
        } as Record<string, unknown>),
        hydrationHistory: overrides?.hydrationHistory ?? p.hydrationHistory,
        creativeActivities: overrides?.creativeActivities ?? p.creativeActivities,
        habits: filterDeletedHabits(overrides?.habits ?? p.habits),
        ...(habitSyncFields(true) as Record<string, unknown>),
        memories: overrides?.memories ?? p.memories,
        quietMode: overrides?.quietMode ?? p.quietMode,
        quietUntilTs: p.quietUntilTs,
        quietModeUpdatedAt: (() => {
          try {
            return Number(localStorage.getItem('dayrhythm_quiet_mode_updated_at_v1') || 0) || Date.now();
          } catch {
            return Date.now();
          }
        })(),
        adhanOverrideSilent: overrides?.adhanOverrideSilent ?? p.adhanOverrideSilent,
        sanctuaryOverrideUntilMs: p.sanctuaryOverrideUntilMs,
        waterRemindersEnabled: overrides?.waterRemindersEnabled ?? p.waterRemindersEnabled,
        phoneChargeLimitPct: overrides?.phoneChargeLimitPct ?? p.phoneChargeLimitPct,
        smartChargeAlertEnabled: overrides?.smartChargeAlertEnabled ?? p.smartChargeAlertEnabled,
        smartChargeKeepUntilUnplugged: overrides?.smartChargeKeepUntilUnplugged ?? p.smartChargeKeepUntilUnplugged,
        capsuleSoundKey: normalizeCapsuleSoundKey(
          overrides?.capsuleSoundKey ?? overrides?.capsulePrefs?.soundKey ?? p.capsulePrefs.soundKey
        ),
        selectedLogoId: overrides?.selectedLogoId ?? p.selectedLogoId,
        travelState: overrides?.travelState ?? p.travelState,
        chatMessages: (overrides?.chatMessages ?? p.chatMessages).slice(-50),
        ...dayTaskBackupFields(),
      };

      setIsSyncingGoogleDrive(true);
      try {
        const ok = await saveToGoogleDriveAppData(token, backup);
        if (ok && p.account?.current === session) {
          setGoogleDriveSynced(true);
          hasHydratedGoogleDriveRef.current = true;
          onSyncPulse?.();
          return true;
        }
        return false;
      } catch (err) {
        console.warn('Failed pushing immediate backup to Google Drive:', err);
        return false;
      } finally {
        setIsSyncingGoogleDrive(false);
      }
    },
    [
      p.lifeProfile, p.medications, p.hydrationHistory, p.creativeActivities, p.habits, p.memories,
      p.quietMode, p.quietUntilTs, p.adhanOverrideSilent, p.sanctuaryOverrideUntilMs,
      p.waterRemindersEnabled, p.phoneChargeLimitPct, p.smartChargeAlertEnabled, p.smartChargeKeepUntilUnplugged,
      p.capsulePrefs.soundKey, p.selectedLogoId, p.travelState, p.chatMessages,
      hasHydratedGoogleDriveRef, setGoogleDriveSynced, setIsSyncingGoogleDrive, onSyncPulse,
    ]
  );

  return { hydrateGoogleDriveOnce, pushFullCloudBackupImmediately };
}
