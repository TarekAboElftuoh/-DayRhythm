import React from 'react';
import { List, Repeat, Timer } from 'lucide-react';
import { DeadlinePill } from './DeadlinePill';
import { NotesPill } from './NotesTray';
import { SubtasksPill } from './SubtasksTray';
import { sheetPill, taskSheetTokens } from './taskSheetTokens';

export type TaskSheetTrayId = 'duration' | 'list' | 'repeat' | 'notes' | 'subtasks';

export interface TaskSheetPillBarProps {
  tray: TaskSheetTrayId | null;
  onToggleTray: (id: TaskSheetTrayId) => void;
  durationMin?: number;
  listId: string;
  hasRecurrence: boolean;
  dueDate?: string;
  todayIso: string;
  onDueDateChange: (dueDate: string | undefined) => void;
  hasNotes: boolean;
  subtasksCount: number;
}

/** 2-row breathable grid pill bar inside the 28px-safe rail (no horizontal scrolling). */
export const TaskSheetPillBar: React.FC<TaskSheetPillBarProps> = ({
  tray,
  onToggleTray,
  durationMin,
  listId,
  hasRecurrence,
  dueDate,
  todayIso,
  onDueDateChange,
  hasNotes,
  subtasksCount,
}) => (
  <div className={`${taskSheetTokens.rail} space-y-2`}>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      <button
        type="button"
        aria-expanded={tray === 'duration'}
        onClick={() => onToggleTray('duration')}
        className={sheetPill(tray === 'duration' || Boolean(durationMin))}
      >
        <Timer strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">
          {durationMin ? <><bdi dir="ltr" className="font-mono-tabular">{durationMin}</bdi> د</> : 'مدة'}
        </span>
      </button>

      <button
        type="button"
        aria-expanded={tray === 'list'}
        onClick={() => onToggleTray('list')}
        className={sheetPill(tray === 'list')}
      >
        <List strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{listId || 'قائمة'}</span>
      </button>

      <button
        type="button"
        aria-expanded={tray === 'repeat'}
        onClick={() => onToggleTray('repeat')}
        className={sheetPill(tray === 'repeat' || hasRecurrence)}
      >
        <Repeat strokeWidth={1.75} className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 truncate">{hasRecurrence ? 'متكررة' : 'تكرار'}</span>
      </button>

      <DeadlinePill value={dueDate} todayIso={todayIso} onChange={onDueDateChange} />
    </div>

    <div className="grid grid-cols-2 gap-2">
      <NotesPill hasNotes={hasNotes} open={tray === 'notes'} onToggle={() => onToggleTray('notes')} />
      <SubtasksPill count={subtasksCount} open={tray === 'subtasks'} onToggle={() => onToggleTray('subtasks')} />
    </div>
  </div>
);
