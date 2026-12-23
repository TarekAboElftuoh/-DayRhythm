import type { CreativeActivityItem, CreativeCadence } from './integrations';
import type { DayTask } from './dayTask';
import type { HabitConsistency30Day, HabitDayOutcome } from './waveOne';

export type DynamicHabitStatus = 'active' | 'planned';

export type DynamicHabitAnchor =
  | 'after-wake'
  | 'before-sleep'
  | 'after-fajr'
  | 'sunrise-light'
  | 'duha'
  | 'after-dhuhr'
  | 'after-asr'
  | 'pre-maghrib'
  | 'after-maghrib'
  | 'after-isha'
  | 'sun-morning' | 'sun-noon' | 'sun-evening'
  | 'sun-morning-end' | 'sun-noon-end' | 'sun-evening-end'
  | 'any-free-slot';

/** Computed sun-session times (structural subset of ComputedSunlightSession) fed to habit anchor consumers. */
export interface HabitSunSession {
  id: 'morning' | 'noon' | 'evening';
  startMinutes: number;
  windowEndMinutes: number;
  /** End of the session itself (Auto mode changes it); magnet "after" sticks to it. */
  endMinutes?: number;
  /** Today's snooze already included in startMinutes / endMinutes. */
  snoozeMin?: number;
  /** false = the session is switched off. */
  enabled?: boolean;
  isCloudBlocked?: boolean;
  /** Why sun-linked habits skip this session today (travel pause, quiet day, off, cloud). */
  offReasonAr?: string;
}
export type HabitSunSessions = ReadonlyArray<HabitSunSession>;

export type HabitCadence = 'daily' | 'weekly' | 'biweekly' | 'monthly';

export type SuhoorPolicy = 'allow' | 'skip-fasting';

export type HabitMagnetPeriod =
  | 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha'
  | 'sun-morning' | 'sun-noon' | 'sun-evening'
  /** wake: "after" only; sleep: "before" only. */
  | 'wake' | 'sleep';

/** Link from a habit to a prayer or sun session: when the period moves, the habit moves with it. */
export interface HabitMagnet {
  period: HabitMagnetPeriod;
  edge: 'before' | 'after';
  /** 0–60 whole minutes, always away from the period. Omitted when 0. */
  offsetMin?: number;
  /** Before prayer, count the protected lead as part of the requested gap. */
  fromAdhan?: boolean;
  /** Range mode (edge 'after' only): the habit spans from this link to the "before" side of `untilPeriod`. */
  untilPeriod?: HabitMagnetPeriod;
  /** 0–60 whole minutes before `untilPeriod`. Omitted when 0. */
  untilOffsetMin?: number;
}

/** Cadence + fixed-time fields shared by DynamicHabit and add/update payloads. */
export interface HabitScheduleFields {
  /** Prayer gap in minutes, converted to a magnet when saved. */
  anchorOffsetMin?: number;
  /** Defaults to weekly when daysOfWeek is set, otherwise daily. */
  cadence?: HabitCadence;
  upcomingLeadDays?: number;
  /** monthly: 1–31 (clamped to the month's last day). */
  dayOfMonth?: number;
  /** monthly "every N days" (2–365) from intervalStartIso; older app versions fall back to dayOfMonth. */
  intervalDays?: number;
  intervalStartIso?: string;
  /** biweekly: YYYY-MM-DD anchor date; due every 14 days from it (and on the picked weekdays, if any). */
  biweeklyStartIso?: string;
  /** Fixed clock time HH:MM; when set it replaces the prayer/sunlight anchor for placement. */
  fixedTime24?: string;
  /** Ignored (and dropped on save) while fixedTime24 is set. */
  magnet?: HabitMagnet;
  /** Constraint fields: stored and synced now, read by later planner rounds. */
  reminderOnly?: boolean;
  /** Exclusive habit: never merges with another. Absent = mergeable. */
  lockMerge?: boolean;
  /** Legacy pair permission, unused since merging is the default; kept so older clients' data survives sync. */
  allowOverlapWith?: string[];
  suhoorPolicy?: SuhoorPolicy;
}

export interface DynamicHabitDailyOverride {
  /** Today-only anchor so the period label follows a dragged slot. */
  anchor?: DynamicHabitAnchor;
  startMin?: number;
  durationMin?: number;
  unplaced?: boolean;
  /** Today's resize of a linked habit: this start and length, with the magnet link kept. */
  keepLink?: boolean;
  updatedAtMs?: number;
}

export interface DynamicHabit extends HabitScheduleFields {
  id: string;
  title: string;
  status: DynamicHabitStatus;
  anchor: DynamicHabitAnchor;
  durationMin: number;
  daysOfWeek?: number[];
  skipOnFasting?: boolean;
  completedDates: string[];
  dayOutcomes?: Record<string, HabitDayOutcome>;
  consistency30Day?: HabitConsistency30Day | null;
  /** Date-keyed (YYYY-MM-DD) today-only overrides; preserves permanent dynamic anchor */
  dailyOverrides?: Record<string, DynamicHabitDailyOverride>;
  editedAtMs?: number; dayStamps?: Record<string, number>;
}

export interface ResolvedHabitPlacement {
  habit: DynamicHabit;
  dueToday: boolean;
  completedToday: boolean;
  /** Why the habit is not due, or due but unplaced. */
  skippedReasonAr?: string;
  /** Replaces the period label, e.g. "بعد القيلولة". */
  labelAr?: string;
  slot: {
    startMin: number;
    endMin: number;
    time24: string;
    windowLabel: string;
  } | null;
  isFallbackSlot: boolean;
  isFlexibleUnplaced: boolean;
  /** Period of the active slot when it was moved off the habit's anchor (override / fixed / fallback). */
  activeAnchor?: DynamicHabitAnchor;
}

export interface HabitActionProposal extends HabitScheduleFields {
  operation: 'add' | 'update' | 'pause' | 'activate' | 'remove' | 'toggle_today';
  habitId?: string;
  title: string;
  status?: DynamicHabitStatus;
  anchor?: DynamicHabitAnchor;
  durationMin?: number;
  daysOfWeek?: number[];
  skipOnFasting?: boolean;
}

export interface HabitExecutionResult {
  id: string;
  title: string;
  operation: string;
  status: string;
}

export interface FreeTimeSlot {
  startMin: number;
  endMin: number;
  durationMin: number;
  label?: string;
}

export interface FreeWindow {
  startMin: number;
  endMin: number;
  durationMin: number;
  label: string;
}

export interface CreativeActivityPlacement {
  activity: CreativeActivityItem;
  cadence: CreativeCadence;
  sessionsInPeriod: number;
  goalInPeriod: number;
  periodLabelAr: string;
  sessionsThisWeek: number;
  doneToday: boolean;
  suggestedSlot: { startMin: number; endMin: number; time24: string } | null;
}

export interface TomorrowAlertInfo {
  tomorrowIso: string;
  weekdayAr: string;
  isBusy: boolean;
  hasSpecialEvent: boolean;
  eventCount: number;
  totalHours: number;
  specialEvents: Array<{ title: string; timeLabel: string; reasonAr: string }>;
  headlineAr: string;
  detailAr: string;
}

export interface DeletedWorkspaceSnapshot {
  opId: string;
  kind: 'task' | 'event';
  title: string;
  taskListId?: string;
  notes?: string;
  dueDateIso?: string;
  calendarId?: string;
  dateIso?: string;
  startTime24?: string;
  durationMinutes?: number;
  description?: string;
  /** Full DayTask for undo restore (keeps subtasks/priority). */
  dayTask?: DayTask;
  deletedAtMs: number;
}

export interface WorkspaceSyncSignal {
  opId: string;
  clientId: string;
  scope:
    | 'calendar'
    | 'tasks'
    | 'all'
    | 'alarm_dismiss'
    | 'alarm_trigger'
    | 'schedule_blocks'
    | 'clear_notifications'
    | 'settings_patch';
  action: string;
  timestampMs: number;
  extra?: Record<string, unknown>;
}

export interface TodayCalendarMeta {
  weekdayAr: string;
  weekdayEn: string;
  gregorianAr: string;
  gregorianEn: string;
  hijriDay: number;
  hijriMonth: number; // 1..12 (9 = Ramadan), 0 if unavailable
  hijriMonthAr: string;
  hijriYear: number;
  hijriFullAr: string;
  isRamadan: boolean; // True strictly when Hijri month === 9
  isFullMoonWhiteDay: boolean; // 13, 14, 15 Hijri
}

