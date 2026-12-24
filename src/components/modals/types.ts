import { lazy, Suspense, type ComponentProps } from 'react';
import {
  ActiveTab,
  AppLanguage,
  DynamicHabit,
  GeoLocation,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PhoneBatteryTelemetry,
  PomodoroState,
  QuietModeType,
  ScheduleBlock,
  SoundRepeatSetting,
  SunlightSettings,
  TaskSoundCategory,
  TravelState,
} from '../../types/dayrhythm';
import type { CapsulePrefs } from '../FloatingPiPCapsule';
import { PersistentAlertOverlay } from '../PersistentAlertOverlay';
import type { SyncedRhythmPayload } from '../../firebase';
import type { UpdateCheckResult } from '../../services/updateCheckService';
import type { FocusController } from '../../app/useFocusActions';

export const FloatingPiPCapsule = lazy(() =>
  import('../FloatingPiPCapsule').then((m) => ({ default: m.FloatingPiPCapsule }))
);
export const LifeProfileModal = lazy(() =>
  import('../LifeProfileModal').then((m) => ({ default: m.LifeProfileModal }))
);
export const TravelModeModal = lazy(() =>
  import('../TravelModeModal').then((m) => ({ default: m.TravelModeModal }))
);
export const PomodoroModal = lazy(() =>
  import('../PomodoroModal').then((m) => ({ default: m.PomodoroModal }))
);
export const LogoPickerModal = lazy(() =>
  import('../LogoPickerModal').then((m) => ({ default: m.LogoPickerModal }))
);

export type FloatingPiPProps = ComponentProps<typeof FloatingPiPCapsule>;
export type LifeProfileProps = ComponentProps<typeof LifeProfileModal>;
export type PersistentAlertProps = ComponentProps<typeof PersistentAlertOverlay>;

export interface AppModalsProps {
  activeBrandLogo: { id: string; titleAr: string; src: string };
  activeLocation: GeoLocation;
  activeTimeZone: string;
  capsulePrefs: CapsulePrefs;
  capsuleTimerState: {
    emoji: string;
    title: string;
    statusLabel: string;
    sourceKind: FloatingPiPProps['sourceKind'];
    countdownText: string;
    isNow: boolean;
    isUrgent: boolean;
    progressRatio: number;
    targetEpochMs: number;
    durationSeconds: number;
    calendarTrack: FloatingPiPProps['calendarTrack'];
    taskTrack: FloatingPiPProps['taskTrack'];
    upcomingQueue: FloatingPiPProps['upcomingQueue'];
  };
  googleDriveSynced: boolean;
  handleAcknowledgeAudioAlert: (opts?: { occurrenceKey?: string; completeLocal?: () => void }) => void;
  handleToggleComplete: (id: string, forceDone?: boolean) => void;
  handleAddMemory: LifeProfileProps['onAddMemory'];
  handleApplyTravel: (nextTravel: TravelState) => void;
  handleCheckAppUpdates: () => void;
  handleDeleteMemory: LifeProfileProps['onDeleteMemory'];
  handleDetectGpsLocation: () => Promise<void>;
  handleDisableTravel: () => void;
  handleExportBackupJson: () => void;
  handleGoogleSignIn?: () => Promise<void>;
  handleGoogleSignOut: () => Promise<void>;
  handleImportBackupJson: (rawText: string) => Promise<{ ok: boolean; summaryAr: string }>;
  handleLogWaterCup: (opts?: { alertKey?: string; slotIndex?: number }) => void;
  handleResetBrandLogo: () => void;
  handleSelectBrandLogo: (id: string) => void;
  handleSelectTab: (tab: ActiveTab) => void;
  handleSnoozeAlert: (alertItem: NonNullable<PersistentAlertProps['alert']>, minutes: number, options?: { localOnly?: boolean }) => void;
  handleStopSmartChargeAlert: () => void;
  handleToggleBiweeklyPcCleanup: (v: boolean) => void;
  handleToggleIncludePrayerAnchors: () => void;
  handleToggleLanguage: () => void;
  handleToggleLowEnergyToday: () => void;
  lowEnergyActive: boolean;
  fastingDay: LifeProfileProps['fastingDay'];
  availableUpdate: UpdateCheckResult | null;
  onDismissUpdate?: () => void;
  isCheckingUpdates: boolean;
  adhanOverrideSilent: boolean;
  handleToggleAdhanOverrideSilent: () => void;
  handleToggleMedication: (id: string, doseTime24?: string, opts?: { ensureTaken?: boolean; dateIso?: string }) => void;
  handleUpdateCapsulePrefs: (next: CapsulePrefs) => void;
  handleUpdateLifeProfile: LifeProfileProps['onSaveProfile'];
  handleUpdateMemory: LifeProfileProps['onUpdateMemory'];
  handleUpdateSoundRepeat: (cat: TaskSoundCategory, val: SoundRepeatSetting) => void;
  includeBiweeklyPcCleanup: boolean;
  includePrayerAnchors: boolean;
  waterReminders: LifeProfileProps['waterReminders'];
  isDetectingGps: boolean;
  isLifeProfileModalOpen: boolean;
  isLogoPickerOpen: boolean;
  isPomodoroModalOpen: boolean;
  isSyncingGoogleDrive: boolean;
  isTravelModalOpen: boolean;
  language: AppLanguage;
  lifeProfile: LifeProfile;
  liveBlocks: ScheduleBlock[];
  medications: MedicationItem[];
  habits?: DynamicHabit[];
  memories: MemoryItem[];
  needsAuth: boolean;
  nextMedicationQuick: FloatingPiPProps['nextMedicationQuick'];
  persistentAlert: PersistentAlertProps['alert'];
  phoneBattery: PhoneBatteryTelemetry | null;
  pomodoro: PomodoroState;
  focusController?: FocusController;
  prayers: LifeProfileProps['prayers'];
  pushFullCloudBackupImmediately: () => Promise<boolean>;
  pushToTasksVaultImmediately: (overrides?: Partial<SyncedRhythmPayload>) => Promise<void>;
  quietMode: QuietModeType;
  selectedLogoId: string;
  setIsLifeProfileModalOpen: (open: boolean) => void;
  setIsLogoPickerOpen: (open: boolean) => void;
  setIsPomodoroModalOpen: (open: boolean) => void;
  setIsTravelModalOpen: (open: boolean) => void;
  setPersistentAlert: (alert: PersistentAlertProps['alert']) => void;
  setPomodoro: React.Dispatch<React.SetStateAction<PomodoroState>>;
  sunlightSettings: SunlightSettings;
  handleUpdateSunlightSettings: (next: SunlightSettings) => void;
  todayCairoIso: string;
  travelState: TravelState;
  triggerTaskAlert: LifeProfileProps['onTriggerTaskAlert'];
}

