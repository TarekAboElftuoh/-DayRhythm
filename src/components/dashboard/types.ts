import type {
  ActiveSanctuaryState,
  AppLanguage,
  BatteryGuardState,
  CalendarActionProposal,
  CalendarExecutionResult,
  CreativeActivityPlacement,
  DailyRhythmPlan,
  DeletedWorkspaceSnapshot,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitDailyOverride,
  HabitScheduleFields,
  DynamicHabitStatus,
  GoogleCalendarEventItem,
  GoogleTaskItem,
  HydrationDayLog,
  LifeProfile,
  MedicationActionProposal,
  MedicationFastingPolicy,
  MedicationItem,
  PhoneBatteryTelemetry,
  PomodoroState,
  PrayerTimeItem,
  QuietModeType,
  ResolvedHabitPlacement,
  ScheduleBlock,
  SilentNotificationItem,
  SunlightSettings,
  TaskActionProposal,
  TaskExecutionResult,
  TaskSoundCategory,
  TodayCalendarMeta,
  TomorrowAlertInfo,
  TravelState,
  WeatherHydrationInfo,
} from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../../engines/sunlightEngine';
import type { useDayTasks } from './useDayTasks';

export interface DashboardViewProps {
  /** App-level DayTasks store (single Firestore listener). */
  dayTasks: ReturnType<typeof useDayTasks>;
  language: AppLanguage;
  prayers: PrayerTimeItem[];
  blocks: ScheduleBlock[];
  useOfflineDemo: boolean;
  onToggleOfflineDemo: () => void;
  onToggleComplete: (id: string, forceDone?: boolean) => void;
  onDeleteBlock: (id: string) => void;
  onRestoreBlock: (id: string) => void;
  onRestoreAllDeleted: () => void;
  lastDeletedBlock: ScheduleBlock | null;
  shakeUndoSecondsLeft: number;
  onTriggerShakeUndo: () => void;
  hydrationToday: HydrationDayLog;
  hydrationHistory: HydrationDayLog[];
  onLogWaterCup: () => void;
  onToggleWaterSlot: (index: number) => void;
  medications: MedicationItem[];
  onToggleMedication: (id: string, doseTime24?: string) => void;
  onToggleMedicationDate: (id: string, dateIso: string) => void;
  onRefillMedication: (id: string, newDoses: number, refillAlertDays?: number, mode?: 'set' | 'add') => void;
  onAddMedication: (input: {
    name: string;
    time24?: string;
    times24?: string[];
    doseAnchors?: MedicationItem['doseAnchors'];
    daysOfWeek?: number[];
    fastingPolicy?: MedicationFastingPolicy;
    doseNote?: string;
    courseEndDate?: string;
    remainingDoses?: number;
    totalDoses?: number;
    packSize?: number;
    stripSize?: number;
    refillAlertDays?: number;
  }) => void;
  onUpdateMedication?: (input: MedicationActionProposal) => void;
  showToast?: (msg: string, tone?: 'success' | 'error' | 'warning' | 'info') => void;
  onDeleteMedication: (id: string) => void;
  pomodoro: PomodoroState;
  onOpenPomodoro: () => void;
  travelState: TravelState;
  onSetQuietMode: (mode: QuietModeType, durationMinutes: number) => void;
  calendarConnected: boolean;
  prayersReady?: boolean;
  locationResolutionState?: 'idle' | 'resolving_gps' | 'gps_locked' | 'timezone_fallback';
  calendarUserEmail?: string;
  isLoggingIn: boolean;
  calendarEvents: GoogleCalendarEventItem[];
  googleTasks: GoogleTaskItem[];
  onGoogleSignIn: () => Promise<void>;
  onExecuteCalendarActions: (
    actions: CalendarActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: CalendarExecutionResult[] }>;
  onExecuteTaskActions: (
    taskActions: TaskActionProposal[]
  ) => Promise<{ googleSynced: boolean; results: TaskExecutionResult[] }>;
  onOpenAssistant: () => void;
  batteryGuard: BatteryGuardState;
  phoneBattery: PhoneBatteryTelemetry | null;
  phoneChargeLimitPct: number;
  phoneChargeAlertDismissed: boolean;
  onDismissPhoneChargeAlert: () => void;
  smartChargeAudioActive: boolean;
  lifeProfile: LifeProfile;
  dailyRhythmPlan: DailyRhythmPlan;
  onOpenLifeProfile: () => void;
  activeSanctuary: ActiveSanctuaryState;
  onCancelActiveSanctuaryEarly?: () => void;
  silentNotifications: SilentNotificationItem[];
  onClearSilentNotifications: () => void;
  activeAudioAlert: {
    id: string;
    title: string;
    category: TaskSoundCategory;
    isContinuous?: boolean;
  } | null;
  hasPersistentAlert?: boolean;
  onAcknowledgeAudioAlert: () => void;
  onTriggerTaskAlert: (
    title: string,
    category: TaskSoundCategory,
    options?: { bypassSanctuary?: boolean; privacyEmoji?: string }
  ) => void;
  weatherInfo: WeatherHydrationInfo | null;
  activeTimeZone?: string;
  onOpenAssistantWithPrompt: (prompt: string) => void;
  todayCalendarMeta: TodayCalendarMeta;
  creativePlacements: CreativeActivityPlacement[];
  onToggleCreativeToday: (activityId: string) => void;
  onDeleteCreativeActivity: (id: string) => void;
  onScheduleCreativeInCalendar: (placement: CreativeActivityPlacement) => Promise<void>;
  waterRemindersEnabled: boolean;
  notificationPermission: NotificationPermission | 'unsupported';
  onToggleWaterReminders: () => void;
  onRequestNotificationPermission: () => Promise<void>;
  tomorrowAlert: TomorrowAlertInfo | null;
  lowEnergyActive: boolean;
  onToggleLowEnergyToday: () => void;
  lastDeletedWorkspaceItem: DeletedWorkspaceSnapshot | null;
  onUndoWorkspaceDelete: () => Promise<void>;
  onDismissWorkspaceUndo: () => void;
  sunlightSessions?: ComputedSunlightSession[];
  sunlightSettings?: SunlightSettings;
  sunlightEnabled?: boolean;
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
  onAddHabit?: (input: {
    title: string;
    status: DynamicHabitStatus;
    anchor: DynamicHabitAnchor;
    durationMin: number;
    daysOfWeek?: number[];
    skipOnFasting?: boolean;
  } & HabitScheduleFields) => void;
  onUpdateHabit?: (
    id: string,
    patch: {
      title: string;
      status: DynamicHabitStatus;
      anchor: DynamicHabitAnchor;
      durationMin: number;
      daysOfWeek?: number[];
      skipOnFasting?: boolean;
      dailyOverrides?: Record<string, DynamicHabitDailyOverride>;
    } & HabitScheduleFields
  ) => void;
  onToggleHabitToday?: (habitId: string) => void;
  onDeleteHabit?: (habitId: string) => void;
  onToggleHabitStatus?: (habitId: string) => void;
  onToggleHabitLockMerge?: (habitId: string) => void;
}
