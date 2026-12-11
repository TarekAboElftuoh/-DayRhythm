/** Phase 2 Tasks contracts shared by selectors, Tasks UI, and timeline. Types only. */
import type React from 'react';
import type { DayTask, TaskPriority, TaskRecurrence } from '../../types/rhythm/dayTask';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import type { BusySpan } from './taskScrub';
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
  /** Deadline; defaults to `scheduledDate`. */
  dueDate?: string;
  durationMin?: number;
  notes?: string;
  recurrence?: TaskRecurrence;
  allowOverlap?: boolean;
}

export interface TaskCardProps {
  task: DayTask;
  lists: string[];
  dates: string[];
  todayIso: string;
  tomorrowIso: string;
  showList: boolean;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
  onRemove: (task: DayTask) => void;
  onAddList?: (name: string) => void;
  /** Inline editor shown under the row (below 1024px; wider screens use the panel's side sheet). */
  open: boolean;
  /** Row tap. The panel owns which task is open so a re-dated task stays visible while edited. */
  onToggleOpen: (id: string) => void;
  /** Whether inline subtask checklist is expanded under this card. */
  subtasksOpen: boolean;
  onToggleSubtasks: (id: string) => void;
  /** Enables the quick-defer button and inline row (Today view only). */
  showDefer: boolean;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
  /** Set only while a time grid can accept the drop (desktop split view). */
  onStartGridDrag?: (task: DayTask, e: React.PointerEvent<HTMLElement>) => void;
}
