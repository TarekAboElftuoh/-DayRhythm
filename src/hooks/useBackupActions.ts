import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { User } from 'firebase/auth';
import type {
  CreativeActivityItem, DualStreaks, DynamicHabit, HydrationDayLog, LifeProfile, MedicationItem,
  MemoryItem, PomodoroState, QuietModeType, SurfaceTheme, TravelState, UiPrefs,
} from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { SELECTED_LOGO_STORAGE_KEY } from '../components/logoRegistry';
import type { OnePlusDeviceSettings, SyncedRhythmPayload } from '../firebase';
import type { RestoreMode } from './backupRestoreMerge';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { dayCupIds } from '../engines/hydration/hydrationDays';
import { omitUndefined } from '../services/cloudState/saveCloudUserSettings';
import type { FullDayRhythmCloudBackup } from '../services/googleDriveStorage';
import { CAPSULE_PREFS_STORAGE_KEY, PRE_RESTORE_SNAPSHOT_KEY } from '../utils/appHelpers/storage';

import { addDeletedHabitIds, bumpHabitsUpdatedAt } from '../utils/deletedHabits';
import { TRAVEL_STATE_STORAGE_KEY } from '../app/coreStorage';
import { saveCompleted } from '../utils/completedStore';

// Backup code loads on the first export or restore.
const loadExportHelper = () => import('./backupExportHelper');
const loadRestore = () => Promise.all([
  loadExportHelper(), import('./backupRestoreResult'), import('./backupRestoreMerge'),
]);

export interface UseBackupActionsParams {
  activeTimeZone: string;
  adhanOverrideSilent: boolean;
  capsulePrefs: CapsulePrefs;
  creativeActivities: CreativeActivityItem[];
  habits?: DynamicHabit[];
  deviceSettings: OnePlusDeviceSettings;
  firebaseUser: User | null;
  firestoreSynced: boolean;
  hydrationHistory: HydrationDayLog[];
  lifeProfile: LifeProfile;
  localWriteLockUntilRef: MutableRefObject<number>;
  medications: MedicationItem[];
  memories: MemoryItem[];
  pushFullCloudBackupImmediately: (
    customToken?: string,
    overrides?: Partial<FullDayRhythmCloudBackup> & { travelState?: TravelState },
  ) => Promise<boolean>;
  pushToTasksVaultImmediately: (overrides?: Partial<SyncedRhythmPayload>) => Promise<void>;
  quietMode: QuietModeType;
  selectedLogoId: string;
  setCapsulePrefs: Dispatch<SetStateAction<CapsulePrefs>>;
  setCreativeActivities: Dispatch<SetStateAction<CreativeActivityItem[]>>;
  setHabits?: Dispatch<SetStateAction<DynamicHabit[]>>;
  setDeviceSettings: Dispatch<SetStateAction<OnePlusDeviceSettings>>;
  setHydrationHistory: Dispatch<SetStateAction<HydrationDayLog[]>>;
  setLifeProfile: Dispatch<SetStateAction<LifeProfile>>;
  setMedications: Dispatch<SetStateAction<MedicationItem[]>>;
  setMemories: Dispatch<SetStateAction<MemoryItem[]>>;
  setSelectedLogoId: Dispatch<SetStateAction<string>>;
  setStreaks: Dispatch<SetStateAction<DualStreaks>>;
  showToast: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  streaks: DualStreaks;
  surfaceTheme: SurfaceTheme;
  targetCups: number;
  travelState?: TravelState;
  setTravelState?: Dispatch<SetStateAction<TravelState>>;
  completedOverrides?: Record<string, boolean>;
  setCompletedOverrides?: Dispatch<SetStateAction<Record<string, boolean>>>;
  pomodoro?: PomodoroState;
  setPomodoro?: Dispatch<SetStateAction<PomodoroState>>;
}

export function useBackupActions(params: UseBackupActionsParams) {
  const {
    activeTimeZone, capsulePrefs, creativeActivities, habits = [],
    deviceSettings, hydrationHistory, lifeProfile,
    localWriteLockUntilRef, medications, memories, pushFullCloudBackupImmediately,
    pushToTasksVaultImmediately, selectedLogoId, setCapsulePrefs,
    setCreativeActivities, setHabits, setDeviceSettings, setHydrationHistory,
    setLifeProfile, setMedications, setMemories, setSelectedLogoId, setStreaks,
    showToast, streaks, targetCups, travelState, setTravelState,
    completedOverrides, setCompletedOverrides, pomodoro, setPomodoro,
  } = params;

  const handleExportBackupJson = useCallback(async (): Promise<boolean> => {
    const todayIso = getDateIsoInTimeZone(activeTimeZone);
    const ok = await loadExportHelper()
      .then(({ downloadBackupJsonFile }) => downloadBackupJsonFile({
        todayIso, lifeProfile, medications, memories, creativeActivities, habits,
        hydrationHistory, streaks, deviceSettings, selectedLogoId, capsulePrefs,
        travelState, completedOverrides, pomodoro,
      }))
      .catch(() => false);
    showToast(
      ok
        ? `💾 تم تنزيل النسخة الاحتياطية ✓`
        : 'تعذر تنزيل ملف النسخة الاحتياطية — حاول مرة أخرى',
      ok ? 'success' : 'error',
    );
    return ok;
  }, [
    activeTimeZone, capsulePrefs.orientation, capsulePrefs.size, completedOverrides,
    creativeActivities, deviceSettings, habits, hydrationHistory, lifeProfile,
    medications, memories, pomodoro, selectedLogoId, showToast, streaks, travelState,
  ]);

  const handleImportBackupJson = useCallback(
    async (rawText: string, mode: RestoreMode = 'merge'): Promise<{ ok: boolean; summaryAr: string }> => {
      try {
        const [
          { buildBackupJsonPayload, checkBackupFile, importDayTasksFromBackup },
          { buildRestoreResult, restoreSummaryAr },
          { recordMedicationRestore },
        ] = await loadRestore();
        const file = checkBackupFile(rawText);
        if (!file.ok) return { ok: false, summaryAr: file.reasonAr };
        const parsed = file.payload;
        // A backup file must never choose where this device syncs.
        if (parsed.uiPrefs) delete (parsed.uiPrefs as Partial<UiPrefs>).cloudApiUrl;
        const local = {
          activeTimeZone, lifeProfile, deviceSettings, medications, memories, creativeActivities, habits,
          hydrationHistory, streaks, travelState, completedOverrides, selectedLogoId, capsulePrefs,
        };
        const next = buildRestoreResult(parsed, local, mode);
        try {
          window.localStorage.setItem(PRE_RESTORE_SNAPSHOT_KEY, JSON.stringify(buildBackupJsonPayload({
            ...local, todayIso: next.todayIso, pomodoro,
          })));
        } catch {
          return {
            ok: false,
            summaryAr: 'لم يبدأ الاسترجاع: تعذر حفظ نسخة أمان من بياناتك الحالية (مساحة التخزين).',
          };
        }
        localWriteLockUntilRef.current = Date.now() + 800;

        if (next.pomodoro) setPomodoro?.(next.pomodoro);
        if (next.lifeProfile) setLifeProfile(next.lifeProfile);
        if (next.deviceSettings) setDeviceSettings(next.deviceSettings);
        if (next.medications) {
          recordMedicationRestore(next.medications, next.removedMedicationIds);
          setMedications(next.medications);
        }
        if (next.memories) setMemories(next.memories);
        const mergedTasks = importDayTasksFromBackup(mode === 'replace' ? parsed : { ...parsed, uiPrefs: undefined });
        if (next.creativeActivities) setCreativeActivities(next.creativeActivities);
        if (next.habits) {
          addDeletedHabitIds(next.removedHabitIds);
          bumpHabitsUpdatedAt();
          setHabits?.(next.habits);
        }
        if (next.streaks) setStreaks(next.streaks);
        if (next.travelState) setTravelState?.(next.travelState);
        const nextCompleted = next.completedOverrides
          && saveCompleted(next.completedOverrides, next.todayIso).map;
        if (nextCompleted) setCompletedOverrides?.(nextCompleted);
        // Water is sent only when the file actually added cups.
        const water = next.hydrationHistory?.some((day, i) => day !== hydrationHistory[i])
          ? next.hydrationHistory : undefined;
        if (water) setHydrationHistory(water);
        const nextLogo = next.uiPrefs?.selectedLogoId;
        if (nextLogo) setSelectedLogoId(nextLogo);
        if (next.capsulePrefs) setCapsulePrefs(next.capsulePrefs);
        try {
          if (nextLogo) window.localStorage.setItem(SELECTED_LOGO_STORAGE_KEY, nextLogo);
          if (next.capsulePrefs) window.localStorage.setItem(CAPSULE_PREFS_STORAGE_KEY, JSON.stringify(next.capsulePrefs));
          if (next.travelState) window.localStorage.setItem(TRAVEL_STATE_STORAGE_KEY, JSON.stringify(next.travelState));
        } catch {
          // ignore storage errors
        }

        const today = water?.[water.length - 1];
        // Only restored sections are sent, so an untouched setting is never stamped as a new edit.
        const restored = omitUndefined({
          medications: next.medications,
          memories: next.memories,
          creativeActivities: next.creativeActivities,
          habits: next.habits,
          deviceSettings: next.deviceSettings,
          lifeProfile: next.lifeProfile,
          uiPrefs: next.uiPrefs,
          travelState: next.travelState,
        });
        void pushToTasksVaultImmediately({
          ...restored,
          ...(nextCompleted && { completedOverrides: nextCompleted }),
          ...(next.pomodoro && { pomodoro: next.pomodoro }),
          ...(today && {
            hydrationDateKey: today.dateKey,
            cupsLogged: today.cupsLogged,
            targetCups: today.targetCups ?? targetCups,
            hydrationWeeklyCounts: water?.map((d) => d.cupsLogged),
            hydrationSlotOpIds: dayCupIds(today),
            hydrationRemovedOpIds: today.removedOpIds ?? [],
            hydrationUpdatedAtMs: today.hydrationUpdatedAtMs ?? 0,
          }),
          ...(next.streaks && {
            dailyCommitmentDays: next.streaks.dailyCommitmentDays,
            dailyCommitmentDoneToday: next.streaks.dailyCommitmentDoneToday,
          }),
        });
        // Passed explicitly: this closure still holds the pre-restore state.
        void pushFullCloudBackupImmediately(undefined, {
          ...restored,
          ...(water && { hydrationHistory: water }),
          ...(nextLogo && { selectedLogoId: nextLogo }),
        });

        const fileTasks = Array.isArray(parsed.dayTasks) ? parsed.dayTasks.length : 0;
        const summaryAr = restoreSummaryAr(next, local, fileTasks, mergedTasks);
        showToast(summaryAr);
        return { ok: true, summaryAr };
      } catch {
        return { ok: false, summaryAr: 'تعذر إكمال الاسترجاع — أعد المحاولة.' };
      }
    },
    [
      activeTimeZone, capsulePrefs, completedOverrides, creativeActivities, habits, deviceSettings,
      hydrationHistory, lifeProfile, localWriteLockUntilRef, medications, memories, pomodoro,
      pushFullCloudBackupImmediately, pushToTasksVaultImmediately, selectedLogoId, setCapsulePrefs,
      setCompletedOverrides, setCreativeActivities, setHabits, setDeviceSettings, setHydrationHistory,
      setLifeProfile, setMedications, setMemories, setPomodoro, setSelectedLogoId, setStreaks,
      setTravelState, showToast, streaks, targetCups, travelState,
    ]
  );

  return {
    handleExportBackupJson,
    handleImportBackupJson,
  };
}
