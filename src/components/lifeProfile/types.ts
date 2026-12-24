import type { PreviewAlertOptions } from './AlertExtraPreviews';
import type { FastingDayControl } from './FastingDayRow';
import type { UpdateCheckResult } from '../../services/updateCheckService';
import type {
  AppLanguage,
  LifeProfile,
  MemoryCategory,
  MemoryItem,
  PrayerTimeItem,
  SoundRepeatMap,
  SoundRepeatSetting,
  SunlightSettings,
  TaskSoundCategory,
} from '../../types/dayrhythm';

export { useIsMobileViewport } from '../../hooks/useIsMobileViewport';

export interface WaterRemindersControl {
  enabled: boolean;
  permission: NotificationPermission | 'unsupported';
  onToggle: () => void;
  onRequestPermission: () => Promise<void>;
}

export interface LifeProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: LifeProfile;
  prayers: PrayerTimeItem[];
  language: AppLanguage;
  onToggleLanguage: () => void;
  lowEnergyActive: boolean;
  onToggleLowEnergyToday: () => void;
  travelActive: boolean;
  onOpenTravel: () => void;
  fastingDay?: FastingDayControl;
  onOpenDeviceTab: () => void;
  memories: MemoryItem[];
  onAddMemory: (input: { category: MemoryCategory; ruleText: string }) => void;
  onUpdateMemory?: (id: string, patch: { category: MemoryCategory; ruleText: string }) => void;
  onDeleteMemory: (id: string) => void;
  onSaveProfile: (next: LifeProfile) => void;
  onDetectGpsLocation: () => Promise<void>;
  isDetectingGps: boolean;
  includePrayerAnchors?: boolean;
  onToggleIncludePrayerAnchors?: () => void;
  waterReminders?: WaterRemindersControl;
  adhanOverrideSilent?: boolean;
  onToggleAdhanOverrideSilent?: () => void;
  calendarConnected?: boolean;
  onGoogleSignIn?: () => Promise<void>;
  onGoogleSignOut?: () => Promise<void>;
  soundRepeats?: SoundRepeatMap;
  onUpdateSoundRepeat?: (category: TaskSoundCategory, setting: SoundRepeatSetting) => void;
  onTriggerTaskAlert?: (
    title: string,
    category: TaskSoundCategory,
    options?: PreviewAlertOptions
  ) => void;
  activeBrandLogo?: { titleAr: string; src: string; isDefault?: boolean } | null;
  onOpenLogoPicker?: () => void;
  googleDriveSynced?: boolean;
  onSyncGoogleDriveNow?: () => Promise<boolean>;
  isSyncingGoogleDrive?: boolean;
  onExportBackupJson?: () => void;
  onImportBackupJson?: (rawText: string) => Promise<{
    ok: boolean;
    summaryAr: string;
  }>;
  sunlightSettings?: SunlightSettings;
  onUpdateSunlightSettings?: (next: SunlightSettings) => void;
  availableUpdate?: UpdateCheckResult | null;
  onDismissUpdate?: () => void;
}

export type NumericProfileKey =
  | 'weightKg'
  | 'heightCm'
  | 'cupSizeMl'
  | 'suhoorLeadMinutes'
  | 'sleepTargetMinutes'
  | 'adhanLeadMinutes';

export const NUMERIC_FIELD_BOUNDS: Record<
  NumericProfileKey,
  { min: number; max: number; fallback: number; allowFloat?: boolean }
> = {
  weightKg: { min: 30, max: 250, fallback: 70, allowFloat: true },
  heightCm: { min: 120, max: 230, fallback: 177 },
  cupSizeMl: { min: 100, max: 1000, fallback: 250 },
  suhoorLeadMinutes: { min: 10, max: 120, fallback: 50 },
  sleepTargetMinutes: { min: 240, max: 720, fallback: 450 },
  adhanLeadMinutes: { min: 0, max: 30, fallback: 0 },
};

export function clampNumericProfileField(key: NumericProfileKey, raw: string | number): number {
  const { min, max, fallback, allowFloat } = NUMERIC_FIELD_BOUNDS[key];
  if (typeof raw === 'string' && raw.trim() === '') return fallback;
  const parsed = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  const clamped = Math.min(max, Math.max(min, parsed));
  return allowFloat ? Math.round(clamped * 10) / 10 : Math.round(clamped);
}
