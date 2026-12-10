/** Canonical DayTask contract (Phase 1A). One model for app state, Firestore, Spirc, SQLite, backups and AI. */

export type TaskPriority = 'high' | 'medium' | 'low';

export interface Subtask { id: string; title: string; done: boolean }

export interface TaskRecurrence {
  freq: 'daily' | 'weekly' | 'monthly';
  interval: number;
  /** 0 = Sunday … 6 = Saturday. */
  byWeekday?: number[];
  /** Inclusive end, YYYY-MM-DD. */
  until?: string;
}

export interface DayTask {
  id: string;
  title: string;
  completed: boolean;
  listId: string;
  priority: TaskPriority;
  subtasks: Subtask[];
  createdAt: number;
  /** 1A: live schedule fields read by TaskCard/Timeline. 1B: dueDate becomes the deadline only. */
  dueDate?: string;
  dueTime?: string;
  notes?: string;
  /** 1A: mirror of dueDate (YYYY-MM-DD), written in lockstep. */
  scheduledDate?: string;
  /** 1A: mirror of dueTime (HH:mm 24h), written in lockstep. */
  scheduledTime?: string;
  /** Length on the timeline; absent = point in time. */
  durationMin?: number;
  recurrence?: TaskRecurrence;
  actualDurationMin?: number;
  /** Epoch ms; set on completed false→true, cleared on reopen. */
  completedAt?: number;
  rolledOver?: boolean;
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
