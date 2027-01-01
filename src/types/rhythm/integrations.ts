import type { DayTask, Subtask, TaskPriority, TaskRecurrence } from './dayTask';
import type { MedicationDoseFollowUp, MedicationDoseLedgerEntry, PrayerAnchor, PrayerAnchorRef } from './waveOne';

export interface GoogleCalendarInfo {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
}

export interface GoogleCalendarEventItem {
  id: string;
  calendarId?: string;
  calendarTitle?: string;
  calendarColor?: string;
  summary: string;
  start: string;
  end: string;
  isAllDay?: boolean;
  description: string;
  location?: string;
  htmlLink?: string;
  status?: string;
  isRecurring?: boolean;
  recurringEventId?: string;
}

export interface CalendarActionProposal {
  operation: 'create' | 'update' | 'delete' | 'shift';
  eventId?: string;
  calendarId?: string;
  title: string;
  /** A timeline move changes the time without writing back a potentially stale title. */
  preserveTitle?: true;
  dateIso?: string;
  startTime24?: string;
  /** Relative start ("in 5 minutes"): the app turns it into dateIso/startTime24 from its own clock. */
  startInMinutes?: number;
  durationMinutes?: number;
  description?: string;
  allowOverlap?: boolean;
  recurrenceRule?: 'DAILY' | 'WEEKLY';
  byDays?: string[]; // e.g., ['SU', 'TU', 'TH'] for WEEKLY recurrence
  /** Apply change/deletion across all upcoming days of a recurring series (targets master recurring event) */
  applyToAllDays?: boolean;
  /** Google id chosen by the app for a create, so a retry cannot add the event twice. */
  clientEventId?: string;
}

export interface CalendarExecutionResult {
  title: string;
  operation: string;
  status: string;
  id?: string;
  htmlLink?: string;
  start?: string;
  end?: string;
}

export interface TaskActionProposal {
  operation: 'create' | 'update' | 'complete' | 'reopen' | 'delete';
  taskId?: string;
  taskListId?: string;
  title: string;
  notes?: string;
  dueDateIso?: string;
  priority?: TaskPriority;
  scheduledDate?: string;
  scheduledTime?: string;
  prayerAnchor?: PrayerAnchor | null;
  durationMin?: number;
  subtasks?: Array<Partial<Subtask>>;
  recurrence?: TaskRecurrence;
  allowOverlap?: boolean;
  gridVisibility?: DayTask['gridVisibility'] | 'grid';
  emoji?: string;
  /** Fields to remove. An absent field is left alone. */
  clear?: TaskClearField[];
  /** Client-only: undo restore of a deleted DayTask (same id). */
  restore?: DayTask;
}

/** Phase 2 list operations, separate until the executor handles them. */
export interface TaskListActionProposal {
  operation: 'create_list' | 'rename_list' | 'delete_list';
  listName: string;
  newName?: string;
}

export type TaskClearField =
  | 'scheduledDate' | 'scheduledTime' | 'prayerAnchor' | 'durationMin' | 'subtasks' | 'recurrence' | 'allowOverlap';

export interface TaskExecutionResult {
  title: string;
  operation: string;
  status: string;
  id?: string;
  taskListId?: string;
}

export type MedicationFastingPolicy =
  | 'auto-nearest'
  | 'before-fajr'
  | 'after-maghrib'
  | 'skip'
  | 'unchanged';

/** What a medication dose can stick to: an obligatory prayer, this morning's wake, or bedtime. */
export type MedAnchorRef = PrayerAnchorRef | 'wake' | 'sleep';

export type MedDoseAnchor = {
  readonly ref: MedAnchorRef;
  readonly edge: 'before' | 'after';
  readonly offsetMin: number; // 0..120, step 5
};

export interface MedicationItem {
  id: string;
  name: string;
  time24: string;
  times24?: string[]; // Multiple daily doses e.g. ['08:00', '20:00']; empty = flexible / awaiting time
  daysOfWeek?: number[]; // Empty = every day; otherwise 0=Sun..6=Sat (e.g. gym days)
  fastingPolicy?: MedicationFastingPolicy; // How daytime (Fajr-Maghrib) doses behave on fasting days
  takenDosesToday?: string[]; // Dose keys logged on takenDateKey
  doseNote: string;
  takenDateKey: string;
  calendarEventId: string;
  courseEndDate?: string; // Optional YYYY-MM-DD end of medication/supplement course
  remainingDoses?: number; // -1 = untracked, 0..500 = doses left before refill
  totalDoses?: number; // -1 = untracked, 0..500 = initial package/course doses
  refillAlertDays?: number; // 1..14 lead days before running out (default 3)
  takenDates?: string[]; // Up to 31 recent YYYY-MM-DD Cairo date keys when taken (adherence history)
  doseLog?: Record<string, string[]>; // Last 31 days: Cairo date -> logged dose keys ('~' suffix = no pill was removed)
  skippedDoseLog?: Record<string, string[]>; // Cairo date -> manually skipped dose keys
  /** Actual tap times keyed by occurrence key. Legacy doseLog rows have no known timestamp. */
  doseLedger?: Record<string, MedicationDoseLedgerEntry>;
  /** Last change per `date|dose`, for merging two devices. */
  doseStamps?: Record<string, number>;
  minimumDoseIntervalMinutes?: number | null;
  /** At most one pending follow-up, cleared on logging or cancellation. */
  doseFollowUp?: MedicationDoseFollowUp | null;
  packSize?: number; // Pills in one pack; never inflated by leftovers
  stripSize?: number; // Pills in one blister strip, 1..100
  doseAnchors?: Record<string, MedDoseAnchor>; // Keyed by times24 string so dose keys stay stable
  courseEndSource?: 'user' | 'gemini'; // Who set courseEndDate; missing on a tracked stock = old stock guess
  createdDate?: string; // YYYY-MM-DD the medication was added
  createdMinute?: number; // Minute of day (0..1439) when added, so earlier doses on day 1 are not missed
  editedAtMs?: number; // Last edit of the item itself, not of its doses
}

export interface MedicationActionProposal {
  operation: 'add' | 'update' | 'remove' | 'mark_taken';
  dateIso?: string;
  medicationId?: string;
  name: string;
  time24?: string;
  times24?: string[];
  doseAnchors?: Record<string, MedDoseAnchor>;
  daysOfWeek?: number[];
  fastingPolicy?: MedicationFastingPolicy;
  doseNote?: string;
  courseEndDate?: string;
  courseEndSource?: 'user' | 'gemini';
  remainingDoses?: number;
  totalDoses?: number;
  packSize?: number;
  stripSize?: number;
  refillAlertDays?: number;
  minimumDoseIntervalMinutes?: number | null;
}

/** Phase 2 dose operations, separate until the executor handles them. */
export interface MedicationDoseActionProposal {
  operation: 'skip_dose' | 'undo_dose' | 'refill';
  medicationId?: string;
  name: string;
  time24?: string;
  dateIso?: string;
  packs?: number;
}

export interface MedicationExecutionResult {
  name: string;
  operation: string;
  status: string;
  id: string;
}

export type CreativeCadence = 'daily' | 'weekly' | 'monthly';

export interface CreativeActivityItem {
  id: string;
  name: string;
  emoji: string;
  cadence?: CreativeCadence; // daily | weekly | monthly (defaults to weekly)
  goalCount?: number; // 1..31 target sessions per cadence period
  weeklyGoalSessions: number; // 1..14 legacy weekly alias
  sessionMinutes: number; // 15..240
  loggedDates: string[]; // YYYY-MM-DD
  scheduledTime24: string; // Optional pinned or last scheduled HH:MM
  calendarEventId: string;
  expiresOnDate?: string; // Optional YYYY-MM-DD for temporary projects/hobbies
}

export interface CreativeActivityActionProposal {
  operation: 'add' | 'update' | 'remove' | 'log_today' | 'log_session';
  activityId?: string;
  name: string;
  emoji?: string;
  cadence?: CreativeCadence;
  goalCount?: number;
  weeklyGoalSessions?: number;
  sessionMinutes?: number;
  scheduledTime24?: string;
  expiresOnDate?: string;
}

export interface CreativeExecutionResult {
  name: string;
  operation: string;
  status: string;
  id: string;
}

