import type { GeoLocation } from './core';
import type { HabitActionProposal } from './habits';
import type { AppSettingsPatch, SettingsPatchProposal } from './settingsPatch';
import type { DayMode, FastingExemption, PrayerTimeItem, QuietModeType, ScheduleBlock, SyncTierMode, TravelDeferrableCategory, TravelDurationMode } from './core';
import type { CreativeActivityPlacement, DynamicHabit, FreeTimeSlot, FreeWindow, ResolvedHabitPlacement, TodayCalendarMeta, TomorrowAlertInfo } from './habits';
import type { CreativeActivityActionProposal, CreativeActivityItem, GoogleCalendarEventItem, MedicationActionProposal, MedicationItem, TaskActionProposal, CalendarActionProposal } from './integrations';
import type { ActiveSanctuaryState, GmailDigestItem, HydrationScheduleSlot, LifeProfile, MemoryActionProposal, MemoryItem, SilentNotificationItem, WeatherHydrationInfo } from './profile';
import type { FocusSession } from './waveOne';
import type { AiRuntimeActionLists } from './aiActions';

import type { SeasonalSleepGuidance, SeasonalSleepMode } from './sleepPlanTypes';
export type * from './sleepPlanTypes';

export interface DailyRhythmPlan {
  weekday?: number; // 0=Sun..6=Sat of the planned day (drives Jumu'ah)
  isFastingToday: boolean;
  isFastingTomorrow: boolean;
  isRamadan: boolean;
  fastingReasonAr: string;
  /** Whether today is scheduled as a fasting day before any manual override. */
  autoFastToday?: boolean;
  /** Set to the plan date when the user chose a normal day, which lifts a fasting habit pause. */
  fastingPauseLiftedIso?: string;
  heatBonusMl: number;
  normalTargetMl: number;
  fastingMinTargetMl: number;
  activeTargetMl: number;
  normalTargetCups: number;
  fastingTargetCups: number;
  activeTargetCups: number;
  cupSizeMl: number;
  hydrationSlots: HydrationScheduleSlot[];
  hydrationCapDeficitCups?: number;
  /** True when a short fasting night cannot safely fit the 1400 ml floor under the hourly cap. */
  hydrationBelowFastingFloor?: boolean;
  bedtimeMin: number;
  /** Wall minutes from the evening date's midnight, before wrapping for display. */
  bedtimeAbsMin?: number;
  previousBedtimeAbsMin?: number;
  tomorrowPrayers?: PrayerTimeItem[];
  wakeMin: number;
  /** Today's wake-up (active day start); wakeMin is tonight's sleep end. */
  dayStartMin: number;
  sunriseMin: number;
  maghribMin: number;
  /** Tomorrow's Suhoor/wake (null when tomorrow is not a fast). */
  suhoorStartMin: number | null;
  /** Today's Suhoor/wake (null when today is not a fast). */
  todaySuhoorStartMin?: number | null;
  coreNightSleepMin: number;
  nightDurationMin?: number;
  coreFeasible?: boolean;
  coreShortfallMin?: number;
  sleepMode?: SeasonalSleepMode;
  postFajrStartMin?: number | null;
  postFajrEndMin?: number | null;
  postFajrDurationMin?: number;
  postFajrSleepMin?: number;
  postFajrIsCore?: boolean;
  qailulahStartMin: number | null;
  qailulahDurationMin: number;
  qailulahSleepMin?: number;
  totalSleepMin: number;
  eveningStudyTrimMin: number;
  sleepDebtMinutes: number;
  nightlyRecoveryMin: number;
  sleepDebtPlanAr: string | null;
  sleepAdviceAr: string;
  conflictWarningAr: string | null;
  autoAdaptationProposalAr: string | null;
  seasonalSleep?: SeasonalSleepGuidance;
  isWorkDayToday: boolean;
}

export interface GroundingPlace {
  title: string;
  uri: string;
  snippets?: string[];
}

export interface GroundingSource {
  title: string;
  uri: string;
}

export interface PendingProposal extends Partial<AiRuntimeActionLists> {
  summaryAr: string;
  actions: CalendarActionProposal[];
  taskActions?: TaskActionProposal[];
  medicationActions?: MedicationActionProposal[];
  creativeActions?: CreativeActivityActionProposal[];
  habitActions?: HabitActionProposal[];
  profileUpdates?: Partial<LifeProfile>;
  memoryActions?: MemoryActionProposal[];
  appSettings?: AppSettingsPatch;
  settingsPatchProposal?: SettingsPatchProposal;
  status: 'pending' | 'confirmed' | 'cancelled';
  fromTextFallback?: boolean;
}

export interface PersistedChatMessage {
  /** `tier0` and `local` only appear on messages saved before the assistant became Gemini-only. */
  provider?: 'tier0' | 'local' | 'cloud';
  id: string;
  role: 'user' | 'model';
  mode: 'chat' | 'maps' | 'search';
  text: string;
  createdAtIso?: string;
  places?: GroundingPlace[];
  sources?: GroundingSource[];
  executionLinks?: Array<{ title: string; htmlLink: string }>;
  pendingProposal?: PendingProposal;
  error?: boolean;
  latencyMs?: number;
  memoriesAppliedCount?: number;
  cached?: boolean;
  retryPrompt?: string;
}

export interface HydrationDayLog {
  dateKey: string;
  labelAr: string;
  cupsLogged: number;
  targetCups: number;
  slots: boolean[];
  slotOpIds?: string[];
  /** Cup size (ml) at the moment each slot was logged, so mid-day cup changes do not re-price past cups. */
  slotCupMl?: number[];
  removedOpIds?: string[];
  hydrationUpdatedAtMs?: number;
}

export interface DualStreaks {
  dailyCommitmentDays: number;
  dailyCommitmentDoneToday: boolean;
  waterTargetDays: number;
  waterTargetDoneToday: boolean;
}

export interface TravelState {
  active: boolean;
  location: GeoLocation;
  distanceKm: number;
  durationMode: TravelDurationMode;
  returnDate?: string;
  deferredCategories?: TravelDeferrableCategory[];
  deferredMedIds?: string[];
  deferredHabitIds?: string[];
  updatedAt?: number;
  postponedTaskIds: string[];
  enabledWorkTaskIds: string[];
}

export interface PomodoroState {
  phase: 'focus' | 'break';
  presetMinutes: 25 | 50 | 5;
  remainingSeconds: number;
  totalSeconds: number;
  isRunning: boolean;
  completedCycles: number;
  /** Local date (YYYY-MM-DD) for which completedCycles was counted; resets daily. */
  cyclesDateKey?: string;
  focusSession?: FocusSession | null;
  /** Wall-clock end of the running phase; null while stopped. */
  endsAtMs?: number | null;
  /** Last manual pause, finish or reset, so that stop travels even without a session. */
  stoppedAtMs?: number;
}

export interface CalendarTombstone {
  id: string;
  blockId: string;
  emojiPair: string;
  categoryAr: string;
  deletedAtIso: string;
  ageDays: number;
}

export interface BatteryGuardState {
  levelPct: number;
  cableConnected: boolean;
  eveningTimeSimMin: number; // e.g., 20:45 = 1245
  autoSilencedByDisconnect: boolean;
  bedtimeGuardTriggered: boolean;
}

export interface PhoneBatteryTelemetry {
  levelPct: number; // 0..100
  charging: boolean;
  chargeLimitPct: number; // 60..100 (default 90)
  chargeTimeRemainingMin?: number; // -1 = unknown, 0..1440 = minutes remaining to full/limit
  temperatureC?: number;
  fastCharging?: boolean;
  thermalGuard?: boolean;
  updatedAtMs: number;
  deviceLabel: string;
}

export interface SharedChangelogEntry {
  id: string;
  version: number;
  timestampStr: string;
  device: 'Web/PC' | 'OnePlus 12R' | 'Gemini API';
  noteAr: string;
  noteEn: string;
}

export interface PeriodicRitualStatus {
  id: 'room_weekly' | 'pc_biweekly' | 'personal_monthly';
  emojiPair: string;
  titleAr: string;
  titleEn: string;
  intervalDays: number;
  timeLabelAr: string;
  daysSinceLast: number;
  lastCompletedIso: string;
  /** Set by "postpone"; cleared when the ritual is completed. */
  postponedUntilIso?: string;
}
