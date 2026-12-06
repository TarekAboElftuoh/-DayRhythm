import { accountCacheId, type AccountHydrationRef } from './accountHydration';
import { useCallback, useRef } from 'react';
import type React from 'react';
import type { User } from 'firebase/auth';
import type {
  AppSettingsPatch,
  CreativeActivityItem,
  DeletedWorkspaceSnapshot,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PeriodicRitualStatus,
  PomodoroState,
  QuietModeType,
  TaskSoundCategory,
  TravelState,
} from '../types/dayrhythm';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import type { AppSyncSettings, SyncedRhythmPayload } from '../firebase/typesAndDefaults';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import { enqueueCloudSettingsSave, mergeUserSettingsPayloads } from '../services/cloudState/hydrationAndSettings';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { stopContinuousAlert, stopSmartChargeCompleteAlert } from '../engines/audioEngine';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { getSavedCloudApiUrl } from '../services/api/transport';
import { persistToNativeSqlite, SPIRC_ACTION, SPIRC_ENTITY, type SpircClusterHandle } from '../services/spircClient';
import { RHYTHM_FIELD_GROUPS } from '../utils/appHelpers/misc';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { loadDeletedMedicationIds, loadMedicationsUpdatedAt, medSyncFields } from '../hooks/medications/storage';
import { filterDeletedHabits, habitSyncFields } from '../utils/deletedHabits';
import { toCloudPayload } from '../utils/localOnlyPrefs';
import { saveCompleted } from '../utils/completedStore';
import { SCHEMA_VERSION } from '../utils/schemaMigration';
import { sanitizeRhythmPayload } from './sanitizers';
import { useIncomingRemoteSync } from './useIncomingRemoteSync';
import type { ActiveAlertRef } from './alertMatch';
import { isPlainRecord, toPlainRecord } from './syncBoundaryGuards';
import { readQuietSyncFields, readStoredQuiet, type QuietSyncFields } from './quietModeState';

export interface UseCloudSyncHandlersParams {
  account: AccountHydrationRef;
  firebaseUser: User | null;
  clientIdRef: React.MutableRefObject<string>;
  persistentAlertRef: React.RefObject<ActiveAlertRef | null>;
  seenSyncOpIdsRef: React.MutableRefObject<Set<string>>;
  acknowledgedBlockIdsRef: React.MutableRefObject<Set<string>>;
  lifeProfileRef: React.MutableRefObject<LifeProfile>;
  appSettingsRef: React.MutableRefObject<AppSyncSettings>;
  recentCloudWriteTimestampsRef: React.MutableRefObject<number[]>;
  pendingBurstPatchRef: React.MutableRefObject<Partial<UserSettingsPayload> | null>;
  pendingBurstFlushTimerRef: React.MutableRefObject<number | null>;
  lastSpircFullStateRef: React.MutableRefObject<Record<string, unknown>>;
  spircClusterRef: React.MutableRefObject<SpircClusterHandle | null>;
  isLoadingSettingsRef: React.MutableRefObject<boolean>;
  hasHydratedRemoteRef: React.MutableRefObject<boolean>;
  pendingPatchesBeforeHydrationRef: React.MutableRefObject<Array<Partial<UserSettingsPayload>>>;
  lastServerFieldsRef: React.MutableRefObject<Record<string, string>>;
  saveCloudUserSettingsRef: React.MutableRefObject<(patch?: Partial<UserSettingsPayload>) => Promise<void>>;
  hydrationHistory: HydrationDayLog[];
  lifeProfile: LifeProfile;
  quietMode: QuietModeType;
  quietUntilTs: number | null;
  adhanOverrideSilent: boolean;
  sanctuaryOverrideUntilMs: number;
  medications: MedicationItem[];
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  memories: MemoryItem[];
  completedOverrides: Record<string, boolean>;
  fastingOverride: 'auto' | 'fasting' | 'normal';
  includeBiweeklyPcCleanup: boolean;
  travelState: TravelState;
  pomodoro: PomodoroState;
  periodicRituals: PeriodicRitualStatus[];
  selectedLogoId: string;
  capsulePrefs: CapsulePrefs;
  phoneChargeLimitPct: number;
  smartChargeAlertEnabled: boolean;
  smartChargeKeepUntilUnplugged: boolean;
  waterRemindersEnabled: boolean;
  sunMode: boolean;
  setSmartChargeAudioActive: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveAudioAlert: React.Dispatch<React.SetStateAction<{ id: string; title: string; category: TaskSoundCategory; isContinuous?: boolean } | null>>;
  setPersistentAlert: React.Dispatch<React.SetStateAction<PersistentAlertItem | null>>;
  setAlarmRinging: React.Dispatch<React.SetStateAction<boolean>>;
  setCompletedOverrides: React.Dispatch<React.SetStateAction<Record<string, boolean>>>;
  setLastDeletedWorkspaceItem: React.Dispatch<React.SetStateAction<DeletedWorkspaceSnapshot | null>>;
  setFirestoreSynced: React.Dispatch<React.SetStateAction<boolean>>;
  fetchCalendarEvents: (tokenOverride?: string) => Promise<void>;
  fetchGoogleTasks: (tokenOverride?: string) => Promise<void>;
  refreshWorkspace: (tokenOverride?: string, options?: { forceGmail?: boolean }) => Promise<void>;
  triggerTaskAlert: (title: string, category: TaskSoundCategory, options?: Record<string, unknown>) => void;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
}

/** Completed items travel with the date they were marked, so every device can prune them. */
function withCompletedStamps(payload: Partial<UserSettingsPayload>): Partial<UserSettingsPayload> {
  if (!payload.completedOverrides) return payload;
  const { map, dates } = saveCompleted(payload.completedOverrides);
  return { ...payload, completedOverrides: map, completedOverrideDates: dates };
}

export function useCloudSyncHandlers(p: UseCloudSyncHandlersParams) {
  const { handleIncomingRemoteSync, handleIncomingRemoteSyncRef } = useIncomingRemoteSync(p);

  const saveCloudUserSettingsImmediately = useCallback(
    async (patch?: Partial<UserSettingsPayload & QuietSyncFields>) => {
      const session = p.account.current;
      if (!session || session.uid !== p.firebaseUser?.uid || p.firebaseUser.isAnonymous) return;
      const { uid } = session;
      const urgent = patch !== undefined && ('syncSignal' in patch || 'dismissedKeys' in patch);
      if (!session.ready && !urgent) {
        console.warn('[CloudSync] Write queued: settings are currently unhydrated or loading from cloud.');
        if (patch) p.pendingPatchesBeforeHydrationRef.current.push(patch);
        return;
      }

      let payload: Partial<UserSettingsPayload>;
      if (patch && Object.keys(patch).length > 0) {
        const { quietMode, quietUntilTs, quietModeUpdatedAt, ...settingsPatch } = patch;
        const quietFields = readQuietSyncFields({ quietMode, quietUntilTs, quietModeUpdatedAt });
        if (!quietFields && Object.keys(toCloudPayload(settingsPatch)).length === 0) return;
        const hasMedField =
          patch.medications !== undefined ||
          patch.medicationsUpdatedAt !== undefined ||
          patch.deletedMedicationIds !== undefined;
        payload = {
          ...settingsPatch,
          ...quietFields,
          ...(patch.habits && { habits: filterDeletedHabits(patch.habits) }),
          ...habitSyncFields(Boolean(patch.habits)),
          ...(hasMedField ? medSyncFields(patch.medications !== undefined) : {}),
          ...(patch.medicationsUpdatedAt !== undefined ? { medicationsUpdatedAt: patch.medicationsUpdatedAt } : {}),
          ...(patch.deletedMedicationIds !== undefined ? { deletedMedicationIds: patch.deletedMedicationIds } : {}),
          originClientId: p.clientIdRef.current,
          updatedAtMs: Date.now(),
          schemaVersion: SCHEMA_VERSION,
        } as Partial<UserSettingsPayload>;
      } else {
        const todayEntry = p.hydrationHistory[p.hydrationHistory.length - 1];
        const currentProfile = p.lifeProfileRef.current || p.lifeProfile;
        const todayIso = getDateIsoInTimeZone(currentProfile.currentTimeZone || 'Africa/Cairo');
        const storedQuiet = readStoredQuiet();
        const quietFields = storedQuiet.mode === p.quietMode && storedQuiet.untilTs === p.quietUntilTs
          ? readQuietSyncFields({
            quietMode: storedQuiet.mode,
            quietUntilTs: storedQuiet.untilTs,
            quietModeUpdatedAt: storedQuiet.updatedAt,
          })
          : null;
        payload = {
          hydrationDateKey: todayIso,
          cupsLogged: todayEntry?.cupsLogged ?? 0,
          targetCups: todayEntry?.targetCups ?? 13,
          hydrationWeeklyCounts: p.hydrationHistory.map((d) => d.cupsLogged),
          hydrationSlotOpIds: todayEntry?.slotOpIds ?? [],
          hydrationRemovedOpIds: todayEntry?.removedOpIds ?? [],
          hydrationUpdatedAtMs: todayEntry?.hydrationUpdatedAtMs ?? Date.now(),
          ...quietFields,
          adhanOverrideSilent: p.adhanOverrideSilent,
          sanctuaryOverrideUntilMs: p.sanctuaryOverrideUntilMs,
          lifeProfile: currentProfile,
          medications: p.medications,
          creativeActivities: p.creativeActivities,
          habits: filterDeletedHabits(p.habits),
          ...habitSyncFields(true),
          memories: p.memories,
          originClientId: p.clientIdRef.current,
          completedOverrides: p.completedOverrides,
          fastingOverride: p.fastingOverride,
          // A non-auto override is by definition today's (see resolveFastingOverride).
          ...(p.fastingOverride !== 'auto' && {
            fastingOverrideDateKey: getDateIsoInTimeZone(
              (p.travelState.active && p.travelState.location.timeZone) || currentProfile.currentTimeZone || 'Africa/Cairo'
            ),
          }),
          includeBiweeklyPcCleanup: p.includeBiweeklyPcCleanup,
          travelState: p.travelState,
          pomodoro: p.pomodoro,
          periodicRituals: p.periodicRituals,
          appSettings: { ...p.appSettingsRef.current },
          uiPrefs: sanitizeUiPrefs({
            selectedLogoId: p.selectedLogoId,
            capsuleSoundKey: p.capsulePrefs.soundKey,
            cloudApiUrl: getSavedCloudApiUrl() || undefined,
          }),
          updatedAtMs: Date.now(),
          schemaVersion: SCHEMA_VERSION,
          ...medSyncFields(p.medications.length > 0 || loadMedicationsUpdatedAt() > 0),
        } as Partial<UserSettingsPayload>;
      }

      payload = withCompletedStamps(toCloudPayload(payload));

      const changedSettingKeys = Object.keys(payload).filter((key) => key !== 'updatedAtMs' && key !== 'originClientId');
      payload.fieldUpdatedAtMs = Object.fromEntries(changedSettingKeys.map((key) => [key, payload.updatedAtMs ?? Date.now()]));
      if (session.ready) session.applyFields({ ...payload }, () => {});

      if (session.ready && typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel('dayrhythm_sync');
          bc.postMessage({ type: 'settings_update', settings: { ...payload, changedSettingKeys }, uid, clientId: p.clientIdRef.current, timestampMs: Date.now() });
          bc.close();
        } catch { /* ignore */ }
      }

      // Spirc (WebSocket) frame goes first: burst limiter only throttles Firestore writes.
      const nowBurstMs = Date.now();
      const payloadRecord = isPlainRecord(payload) ? payload : {};
      const mergedFullState = toCloudPayload({ ...p.lastSpircFullStateRef.current, ...payloadRecord });
      const merged = mergedFullState as { habits?: DynamicHabit[] };
      if (merged.habits) merged.habits = filterDeletedHabits(merged.habits);
      if (session.ready) {
        p.lastSpircFullStateRef.current = mergedFullState;
        persistToNativeSqlite(accountCacheId(uid), SPIRC_ENTITY.STATE_V3, nowBurstMs, p.clientIdRef.current, nowBurstMs, false, mergedFullState);
        p.spircClusterRef.current?.sendJsonState('state_v3', SPIRC_ENTITY.STATE_V3, SPIRC_ACTION.UPSERT, { ...mergedFullState, changedSettingKeys });
      }

      p.recentCloudWriteTimestampsRef.current = p.recentCloudWriteTimestampsRef.current.filter((ts) => nowBurstMs - ts < 4000);
      if (!urgent && p.recentCloudWriteTimestampsRef.current.length >= 6) {
        p.pendingBurstPatchRef.current = mergeUserSettingsPayloads(p.pendingBurstPatchRef.current, payload);
        if (p.pendingBurstFlushTimerRef.current === null) {
          p.pendingBurstFlushTimerRef.current = window.setTimeout(() => {
            if (p.account.current !== session) return;
            flushBurst();
          }, 1200);
        }
        return;
      }
      p.recentCloudWriteTimestampsRef.current.push(nowBurstMs);

      flushBurst();
      await persist(payload, urgent);

      function flushBurst(): void {
        if (p.pendingBurstFlushTimerRef.current !== null) window.clearTimeout(p.pendingBurstFlushTimerRef.current);
        p.pendingBurstFlushTimerRef.current = null;
        const queued = p.pendingBurstPatchRef.current;
        p.pendingBurstPatchRef.current = null;
        if (queued) void persist(queued, false);
      }

      async function persist(batch: Partial<UserSettingsPayload>, immediate: boolean) {
        try {
          const ok = await enqueueCloudSettingsSave(uid, batch, immediate);
          if (p.account.current !== session) return;
          if (ok) {
            p.setFirestoreSynced(true);
            try {
              const present = toPlainRecord(batch);
              const sanitized = sanitizeRhythmPayload(batch as SyncedRhythmPayload);
              const sanitizedFull = toPlainRecord(sanitized);
              const updatedFields: Record<string, string> = {};
              for (const group of RHYTHM_FIELD_GROUPS) {
                for (const key of group) {
                  if (present[key] !== undefined) updatedFields[key] = JSON.stringify(sanitizedFull[key] ?? null);
                }
              }
              p.lastServerFieldsRef.current = { ...p.lastServerFieldsRef.current, ...updatedFields };
            } catch { /* ignore */ }
          }
        } catch (err) {
          console.error('[CloudSync] enqueueCloudSettingsSave error:', err);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      p.firebaseUser?.uid, p.firebaseUser?.isAnonymous, p.hydrationHistory, p.lifeProfile,
      p.quietMode, p.quietUntilTs, p.adhanOverrideSilent,
      p.medications, p.creativeActivities, p.habits, p.memories, p.phoneChargeLimitPct,
      p.smartChargeAlertEnabled, p.smartChargeKeepUntilUnplugged, p.waterRemindersEnabled,
      p.sunMode, p.selectedLogoId, p.capsulePrefs,
    ]
  );

  return {
    handleIncomingRemoteSync,
    handleIncomingRemoteSyncRef,
    saveCloudUserSettingsImmediately,
    pushToTasksVaultImmediately: saveCloudUserSettingsImmediately,
  };
}
