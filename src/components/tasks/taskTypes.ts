/** Phase 2 Tasks contracts shared by selectors, Tasks UI, and timeline. Types only. */
import type React from 'react';
import type { DayTask, TaskGridVisibility, TaskPriority, TaskRecurrence } from '../../types/rhythm/dayTask';
import type { PrayerAnchor } from '../../types/rhythm/waveOne';
export type { TaskSort, TaskView } from './taskViews';

export interface TaskFilters {
  query: string;
  /** null = every priority. */
  priority: TaskPriority | null;
  /** null = every list. */
  listId: string | null;
}

export interface UpcomingGroup { dateIso: string; labelAr: string; tasks: DayTask[] }

export interface DayCapacity {
  freeMin: number;
  plannedMin: number;
  /** Planned minutes beyond free time; 0 when it fits. */
  overMin: number;
  /** plannedMin as a percentage of freeMin (may exceed 100). */
  pct: number;
  level: 'calm' | 'tight' | 'over';
}

export interface NewTaskDraft {
  title: string;
  listId: string;
  priority: TaskPriority;
  emoji?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  prayerAnchor?: PrayerAnchor | null;
  /** Deadline; defaults to `scheduledDate`. */
  dueDate?: string;
  durationMin?: number;
  notes?: string;
  recurrence?: TaskRecurrence;
  allowOverlap?: boolean;
  gridVisibility?: TaskGridVisibility;
}

export interface TaskCardProps {
  task: DayTask;
  todayIso: string;
  tomorrowIso: string;
  showList: boolean;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onRemove: (task: DayTask) => void;
  /** Opens the unified edit task sheet for this task id. */
  onOpen: (id: string) => void;
  /** Whether inline subtask checklist is expanded under this card. */
  subtasksOpen: boolean;
  onToggleSubtasks: (id: string) => void;
  /** Enables the quick-defer button and inline row (Today view only). */
  showDefer: boolean;
  /** Set only while a time grid can accept the drop (desktop split view). */
  onStartGridDrag?: (task: DayTask, e: React.PointerEvent<HTMLElement>) => void;
  /** Fires immediately when a task transitions from open -> completed (beat 1 hold). */
  onCompleted?: (id: string) => void;
  /** Fires immediately when a task transitions from completed -> open (cancel hold). */
  onReopened?: (id: string) => void;
}
