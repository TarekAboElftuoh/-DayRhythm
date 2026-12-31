export type PrayerAnchorRef = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

/** Read timing from the named prayer. Offset is nonnegative, in minutes. */
export interface PrayerAnchor {
  readonly ref: PrayerAnchorRef;
  readonly edge: 'before' | 'after';
  readonly offsetMin: number;
}

export interface FocusBlockRef {
  blockId: string;
  dateKey: string;
}

export type FocusSessionPhase = 'running' | 'paused' | 'finished';
export type FocusOutcome = 'completed' | 'partial' | 'abandoned';

export interface FocusSession {
  id: string;
  block?: FocusBlockRef;
  title: string;
  plannedMinutes: number;
  elapsedMinutes: number;
  startedAtMs: number;
  updatedAtMs: number;
  /** Target end while running, actual finish when finished, null while paused. */
  endsAtMs: number | null;
  phase: FocusSessionPhase;
  outcome?: FocusOutcome;
}

export interface FocusBlockResult {
  /** The latest session on this block. */
  sessionId: string;
  /** All sessions on this block that day. */
  actualMinutes: number;
  /** Part of `actualMinutes` from sessions before the latest one. */
  earlierMinutes?: number;
  outcome: FocusOutcome;
  completedAtMs: number;
}

export interface MedicationDoseLedgerEntry {
  /** Scheduled occurrence date, even when the actual tap happens on another date. */
  dateKey: string;
  doseKey: string;
  takenAtMs: number;
}

export interface MedicationDoseFollowUp {
  occurrenceKey: string;
  dueAtMs: number;
}

export const MEDICATION_REFILL_THRESHOLD_DAYS = 5;
export const MEDICATION_FOLLOW_UP_MINUTES = 30;

export type HabitPauseKind = 'travel' | 'illness' | 'fasting' | 'rest';
export interface HabitPause {
  kind: HabitPauseKind;
  startDate: string;
  /** Inclusive date key. */
  endDate: string;
}

export type HabitDayOutcome = 'skipped' | 'missed';
export type HabitWidgetState = 'due' | 'done' | 'skipped' | 'paused';

export interface HabitConsistency30Day {
  windowEndDate: string;
  completedDays: number;
  /** Number due after excluding skips and pauses. */
  dueDays: number;
}
