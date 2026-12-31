/** Canonical DayTask contract (Phase 1A). One model for app state, Firestore, Spirc, SQLite, backups and AI. */

import type { PrayerAnchor } from './waveOne';

export type TaskPriority = 'high' | 'medium' | 'low';

/** What midnight rollover does with an open task's time: silent in the tray, keep it timed, or drop the time. */
export type TaskRolloverMode = 'tray' | 'keep_time' | 'unschedule';

/** Timeline visibility: 'grid' (default, omitted in storage), 'system' (soft/toggleable), or 'hidden' (excluded from grid/tray). */
export type TaskGridVisibility = 'grid' | 'system' | 'hidden';

export interface Subtask { id: string; title: string; done: boolean; completedAt?: number }

export interface TaskRecurrence {
  freq: 'daily' | 'weekly' | 'monthly';
  interval: number;
  /** 0 = Sunday … 6 = Saturday. */
  byWeekday?: number[];
  /** Monthly anchor day (1–31), clamped per month, so a 31st series never drifts to the 28th. */
  byMonthDay?: number;
  /** 'completion' counts from the day the task was done. Absent = 'schedule'. */
  basis?: 'schedule' | 'completion';
  /** Inclusive end, YYYY-MM-DD. */
  until?: string;
}

/** Day a repeating task with no deadline was planned on; valid while it still sits where rollover put it. */
export interface SeriesPhase { date: string; movedTo: string }

/** Time a repeating task had before a today-only defer. Ignored once `scheduledTime` differs from `movedTo` ('' = left untimed). */
export interface DeferredFrom { movedTo: string; scheduledTime?: string; prayerAnchor?: PrayerAnchor | null }

export interface DayTask {
  id: string;
  title: string;
  completed: boolean;
  listId: string;
  priority: TaskPriority;
  subtasks: Subtask[];
  createdAt: number;
  /** Original deadline (YYYY-MM-DD): set on create, never moved by rollover or rescheduling. */
  dueDate?: string;
  /** Legacy: read only to migrate rows written before `updatedAtMs`. */
  dueTime?: string;
  notes?: string;
  /** Live schedule date (YYYY-MM-DD) read by timeline, cards, alarms and reminders. */
  scheduledDate?: string;
  /** Live schedule time (HH:mm 24h); absent = untimed. */
  scheduledTime?: string;
  /** Resolver reads current prayer timings when placing this task. */
  prayerAnchor?: PrayerAnchor | null;
  /** Length on the timeline; absent = point in time. */
  durationMin?: number;
  /** May share time with tasks and habits while still respecting hard locks. */
  allowOverlap?: boolean;
  recurrence?: TaskRecurrence;
  deferredFrom?: DeferredFrom;
  /** Root task id of a recurring series; absent on the root itself. */
  seriesId?: string;
  /** Occurrence index in the series; absent = 0. */
  seq?: number;
  actualDurationMin?: number;
  /** Epoch ms; set on completed false→true, cleared on reopen. */
  completedAt?: number;
  rolledOver?: boolean;
  seriesPhase?: SeriesPhase;
  /** Absent means 'grid' (never stored as 'grid' so legacy docs stay byte-identical). */
  gridVisibility?: 'system' | 'hidden';
  emoji?: string;
  /** LWW clock (epoch ms). Legacy rows migrate to createdAt, never Date.now(). */
  updatedAtMs: number;
  /** Tombstone: local state, Spirc and backups only — never stored in Firestore. */
  deleted?: true;
}

/** Serialized DayTask (Firestore doc / Spirc payload / backup row): undefined optionals omitted. */
export type DayTaskDoc = DayTask;

/** Narrow write surface the hook exposes to executors. `tasks` never contains tombstones. */
export interface DayTaskStoreApi {
  tasks: DayTask[];
  upsert(task: DayTask): void;
  patch(id: string, changes: Partial<DayTask>): void;
  remove(id: string): void;
}
