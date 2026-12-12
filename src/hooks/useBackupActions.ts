import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type { User } from 'firebase/auth';
import {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PomodoroState,
  QuietModeType,
  SurfaceTheme,
  TravelState,
  UiPrefs,
} from '../types/dayrhythm';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { SELECTED_LOGO_STORAGE_KEY } from '../components/logoRegistry';
import {
  OnePlusDeviceSettings,
  sanitizeCreativeActivityItem,
  sanitizeDeviceSettings,
  sanitizeDynamicHabit,
  sanitizeLifeProfile,
  sanitizeMedicationItem,
  sanitizeMemoryItem,
  sanitizeUiPrefs,
  type SyncedRhythmPayload,
} from '../firebase';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { CAPSULE_PREFS_STORAGE_KEY, rollOverHydrationHistoryIfNeeded } from '../utils/appHelpers';

import { bumpHabitsUpdatedAt, reissueDeletedHabitIds } from '../utils/deletedHabits';
import { TRAVEL_STATE_STORAGE_KEY } from '../app/coreStorage';
import { saveCompleted } from '../utils/completedStore';
import {
  downloadBackupJsonFile,
  importDayTasksFromBackup,
  readBackupJsonPayload,
  sanitizeImportedCompletedOverrides,
  sanitizeImportedPomodoro,
  sanitizeImportedStreaks,
  sanitizeImportedTravelState,
} from './backupExportHelper';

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
  pushFullCloudBackupImmediately: () => Promise<boolean>;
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
    activeTimeZone, adhanOverrideSilent, capsulePrefs, creativeActivities, habits = [],
    deviceSettings, firebaseUser, firestoreSynced, hydrationHistory, lifeProfile,
    localWriteLockUntilRef, medications, memories, pushFullCloudBackupImmediately,
    pushToTasksVaultImmediately, quietMode, selectedLogoId, setCapsulePrefs,
    setCreativeActivities, setHabits, setDeviceSettings, setHydrationHistory,
    setLifeProfile, setMedications, setMemories, setSelectedLogoId, setStreaks,
    showToast, streaks, surfaceTheme, targetCups, travelState, setTravelState,
    completedOverrides, setCompletedOverrides, pomodoro, setPomodoro,
  } = params;

  const handleExportBackupJson = useCallback(() => {
    const todayIso = getDateIsoInTimeZone(activeTimeZone);
    const ok = downloadBackupJsonFile({
      todayIso, lifeProfile, medications, memories, creativeActivities, habits,
      hydrationHistory, streaks, deviceSettings, selectedLogoId, capsulePrefs,
      travelState, completedOverrides, pomodoro,
    });
    showToast(
      ok
        ? `💾 تم تنزيل النسخة الاحتياطية الكاملة (dayrhythm-backup-${todayIso}.json) ✓`
        : 'تعذر تنزيل ملف النسخة الاحتياطية — حاول مرة أخرى'
    );
  }, [
    activeTimeZone, capsulePrefs.orientation, capsulePrefs.size, completedOverrides,
    creativeActivities, deviceSettings, habits, hydrationHistory, lifeProfile,
    medications, memories, pomodoro, selectedLogoId, showToast, streaks, travelState,
  ]);

  const handleImportBackupJson = useCallback(
    async (rawText: string): Promise<{ ok: boolean; summaryAr: string }> => {
      try {
        const parsed = readBackupJsonPayload(rawText);
        if (!parsed) {
          return {
            ok: false,
            summaryAr: 'الملف غير صالح — تأكد أنه ملف نسخة احتياطية مُصدّر من «إيقاع اليوم».',
          };
        }
        const nextProfile = parsed.lifeProfile
          ? sanitizeLifeProfile(parsed.lifeProfile as Partial<LifeProfile>)
          : lifeProfile;
        const nextDevice = parsed.deviceSettings
          ? sanitizeDeviceSettings(parsed.deviceSettings as Partial<OnePlusDeviceSettings>)
          : deviceSettings;
        const nextMeds = Array.isArray(parsed.medications)
          ? parsed.medications.map((m) => sanitizeMedicationItem(m as Partial<MedicationItem>))
          : medications;
        const nextMems = Array.isArray(parsed.memories)
          ? parsed.memories.map((m) => sanitizeMemoryItem(m as Partial<MemoryItem>))
          : memories;
        const nextCreative = Array.isArray(parsed.creativeActivities)
          ? parsed.creativeActivities.map((a) =>
              sanitizeCreativeActivityItem(a as Partial<CreativeActivityItem>)
            )
          : creativeActivities;
        const nextHabits = Array.isArray(parsed.habits)
          ? reissueDeletedHabitIds(parsed.habits.map((h) => sanitizeDynamicHabit(h as Partial<DynamicHabit>)))
          : habits;
        const nextUi: UiPrefs =
          (parsed.uiPrefs ? sanitizeUiPrefs(parsed.uiPrefs as Partial<UiPrefs>) : undefined) ?? {
            selectedLogoId,
            capsuleOrientation: capsulePrefs.orientation,
            capsuleSize: capsulePrefs.size,
          };
        const nextStreaks = sanitizeImportedStreaks(parsed.streaks, streaks);
        const nextTravel = sanitizeImportedTravelState(parsed.travelState, travelState);
        const nextCompleted = sanitizeImportedCompletedOverrides(parsed.completedOverrides, completedOverrides);
        const restoreTz = nextProfile.currentTimeZone || activeTimeZone;
        const restoreTodayIso = getDateIsoInTimeZone(restoreTz);
        const nextHydration = Array.isArray(parsed.hydrationHistory) && parsed.hydrationHistory.length === 7
            ? rollOverHydrationHistoryIfNeeded(
                parsed.hydrationHistory as HydrationDayLog[], targetCups, restoreTz
              )
            : hydrationHistory;
        const nextPomodoro = sanitizeImportedPomodoro(parsed.pomodoro);
        localWriteLockUntilRef.current = Date.now() + 800;
        if (nextPomodoro) setPomodoro?.(nextPomodoro);
        setLifeProfile(nextProfile);
        setDeviceSettings(nextDevice);
        setMedications(nextMeds);
        setMemories(nextMems);
        importDayTasksFromBackup(parsed);
        setCreativeActivities(nextCreative);
        if (Array.isArray(parsed.habits)) bumpHabitsUpdatedAt();
        setHabits?.(nextHabits);
        setStreaks(nextStreaks);
        if (parsed.travelState && nextTravel) setTravelState?.(nextTravel);
        if (parsed.completedOverrides && nextCompleted) {
          const saved = saveCompleted(nextCompleted, restoreTodayIso).map;
          setCompletedOverrides?.(saved);
        }
        setHydrationHistory(nextHydration);
        if (nextUi.selectedLogoId) setSelectedLogoId(nextUi.selectedLogoId);
        const nextCapsule = {
          orientation: nextUi.capsuleOrientation ?? capsulePrefs.orientation,
          size: nextUi.capsuleSize ?? capsulePrefs.size,
        };
        setCapsulePrefs(nextCapsule);

        try {
          if (nextUi.selectedLogoId) window.localStorage.setItem(SELECTED_LOGO_STORAGE_KEY, nextUi.selectedLogoId);
          window.localStorage.setItem(CAPSULE_PREFS_STORAGE_KEY, JSON.stringify(nextCapsule));
          if (parsed.travelState && nextTravel) window.localStorage.setItem(TRAVEL_STATE_STORAGE_KEY, JSON.stringify(nextTravel));
        } catch {
          // ignore storage errors
        }
        const todayEntry = nextHydration[nextHydration.length - 1];
        void pushToTasksVaultImmediately({
          hydrationDateKey: restoreTodayIso,
          cupsLogged: todayEntry?.cupsLogged ?? 0,
          targetCups: todayEntry?.targetCups ?? targetCups,
          hydrationWeeklyCounts: nextHydration.map((d) => d.cupsLogged),
          dailyCommitmentDays: nextStreaks.dailyCommitmentDays,
          dailyCommitmentDoneToday: nextStreaks.dailyCommitmentDoneToday,
          quietMode,
          adhanOverrideSilent,
          surfaceTheme,
          deviceSettings: nextDevice,
          lifeProfile: nextProfile,
          medications: nextMeds,
          creativeActivities: nextCreative,
          habits: nextHabits,
          memories: nextMems,
          uiPrefs: nextUi,
          ...(parsed.travelState && nextTravel ? { travelState: nextTravel } : {}),
          ...(parsed.completedOverrides && nextCompleted ? { completedOverrides: nextCompleted } : {}),
        });
        void pushFullCloudBackupImmediately();

        const summaryAr = `تم استرجاع النسخة الاحتياطية بنجاح ✓ (${nextMeds.length} علاج · ${nextMems.length} قاعدة ذاكرة · ${nextCreative.length} نشاط إبداعي)`;
        showToast(summaryAr);
        return { ok: true, summaryAr };
      } catch {
        return {
          ok: false,
          summaryAr: 'تعذر قراءة ملف JSON — تأكد أن الملف سليم وغير تالف.',
        };
      }
    },
    [
      activeTimeZone, adhanOverrideSilent, capsulePrefs.orientation, capsulePrefs.size,
      completedOverrides, creativeActivities, habits, deviceSettings,
      firebaseUser?.emailVerified, firebaseUser?.uid, firestoreSynced, hydrationHistory,
      lifeProfile, localWriteLockUntilRef, medications, memories,
      pushFullCloudBackupImmediately, pushToTasksVaultImmediately, quietMode,
      selectedLogoId, setCapsulePrefs, setCompletedOverrides, setCreativeActivities,
      setHabits, setDeviceSettings, setHydrationHistory, setLifeProfile, setMedications,
      setMemories, setPomodoro, setSelectedLogoId, setStreaks, setTravelState, showToast, streaks,
      surfaceTheme, targetCups, travelState,
    ]
  );

  return {
    handleExportBackupJson,
    handleImportBackupJson,
  };
}
