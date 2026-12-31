import { useCallback, useEffect, useRef } from 'react';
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
import type { FullDayRhythmCloudBackup } from '../services/googleDriveStorage';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { loadDeletedMedicationIds, loadMedicationsUpdatedAt } from '../hooks/medications/storage';
import { filterDeletedHabits, habitSyncFields } from '../utils/deletedHabits';
import type { HydrateDriveCtx } from './hydrateDriveBackup';
import { canWriteDrive, closeDriveWrites } from './driveWriteGate';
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

  const chatRef = useRef(p.chatMessages);
  chatRef.current = p.chatMessages;

  const attemptedRef = useRef<object | null>(null);
  /** Reads Drive. Only a real answer opens writing. Every read after the session's first is silent. */
  const readDrive = useCallback(
    async (customToken?: string, retry = false): Promise<'restored' | 'empty' | 'failed'> => {
      const session = p.account?.current;
      if (p.account && !session) return 'failed';
      const quiet = retry || (Boolean(session) && attemptedRef.current === session);
      attemptedRef.current = session ?? null;
      const token = customToken || (await getOrRefreshCalendarAccessToken());
      if (!token || (p.account && p.account.current !== session)) return 'failed';
      if (!quiet) setIsSyncingGoogleDrive(true);
      try {
        const { hydrateDriveBackup } = await import('./hydrateDriveBackup');
        return await hydrateDriveBackup(token, quiet
          // Longer than the welcome message: a conversation is already on screen.
          ? { ...p, isRetry: true, keepChat: chatRef.current.length > 1, showToast: () => {} } : p);
      } catch (err) {
        console.warn('Failed hydrating Google Drive appData:', err);
        closeDriveWrites(session);
        if (p.account?.current === session) hasHydratedGoogleDriveRef.current = false;
        return 'failed';
      } finally {
        if (!quiet) setIsSyncingGoogleDrive(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [showToast]
  );

  const hydrateGoogleDriveOnce = useCallback(
    async (customToken?: string): Promise<boolean> => (await readDrive(customToken)) !== 'failed',
    [readDrive]
  );

  const retryingRef = useRef<object | null>(null);
  /** Reads Drive again when this session never managed to; one attempt at a time. */
  const retryDriveRead = useCallback(async (customToken?: string) => {
    const session = p.account?.current;
    if (!session?.ready || retryingRef.current === session) return 'failed';
    retryingRef.current = session;
    try {
      return await readDrive(customToken, true);
    } finally {
      if (retryingRef.current === session) retryingRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readDrive]);

  useEffect(() => {
    const retry = () => {
      if (document.visibilityState === 'hidden' || navigator.onLine === false) return;
      const session = p.account?.current;
      if (session?.ready && !canWriteDrive(session)) void retryDriveRead();
    };
    window.addEventListener('online', retry);
    window.addEventListener('dayrhythm:network-recovered', retry);
    document.addEventListener('visibilitychange', retry);
    return () => {
      window.removeEventListener('online', retry);
      window.removeEventListener('dayrhythm:network-recovered', retry);
      document.removeEventListener('visibilitychange', retry);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [retryDriveRead]);

  const pushFullCloudBackupImmediately = useCallback(
    async (
      customToken?: string,
      overrides?: Partial<FullDayRhythmCloudBackup> & { travelState?: TravelState }
    ): Promise<boolean> => {
      const session = p.account?.current;
      if (!session?.ready) return false;
      // Read before any await: a later edit's stamp must not travel with this older list.
      const medicationsUpdatedAt = loadMedicationsUpdatedAt() || Date.now();
      const deletedMedicationIds = loadDeletedMedicationIds();
      const token = customToken || (await getOrRefreshCalendarAccessToken());
      if (!token || p.account?.current !== session) return false;
      if (!canWriteDrive(session)) {
        // After a restore this closure still holds the older state: leave that write to the autosave.
        if ((await retryDriveRead(token)) !== 'empty' || !canWriteDrive(session)) return false;
      }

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
        ...({ medicationsUpdatedAt, deletedMedicationIds } as Record<string, unknown>),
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
        const { saveToGoogleDriveAppData } = await import('../services/googleDriveStorage');
        const canWrite = () => p.account?.current === session && canWriteDrive(session);
        if (!canWrite()) return false;
        const ok = await saveToGoogleDriveAppData(token, backup, canWrite);
        if (ok && canWrite()) {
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
      hasHydratedGoogleDriveRef, setGoogleDriveSynced, setIsSyncingGoogleDrive, onSyncPulse, retryDriveRead,
    ]
  );

  return { hydrateGoogleDriveOnce, pushFullCloudBackupImmediately };
}
