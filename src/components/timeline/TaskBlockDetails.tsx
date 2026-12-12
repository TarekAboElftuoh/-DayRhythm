import React from 'react';
import { CheckCircle2, Circle, Repeat } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { TaskPriority, TaskRecurrence } from '../../types/rhythm/dayTask';
import { AllowOverlapRow } from '../tasks/AllowOverlapRow';
import { useDayTaskStore } from '../tasks/DayTaskStoreContext';
import { LinkifiedText } from '../tasks/LinkifiedText';

const PRIORITY: Partial<Record<TaskPriority, { dot: string; label: string }>> = {
  high: { dot: 'bg-amber-400', label: 'أولوية عالية' },
  medium: { dot: 'bg-[var(--dr-aqua)]', label: 'أولوية متوسطة' },
};

const FREQ_AR: Record<TaskRecurrence['freq'], string> = { daily: 'يومياً', weekly: 'أسبوعياً', monthly: 'شهرياً' };

/** The DayTask behind a grid block: priority, recurrence, notes, subtasks and the overlap switch. */
export const TaskBlockDetails: React.FC<{ dayTaskId: string }> = ({ dayTaskId }) => {
  const store = useDayTaskStore();
  const task = store?.get(dayTaskId);
  if (!store || !task) return null;
  const priority = PRIORITY[task.priority];
  const toggleSubtask = (id: string) => {
    haptic('tick');
    store.patch(task.id, { subtasks: task.subtasks.map((s) => (s.id === id ? { ...s, done: !s.done } : s)) });
  };

  return (
    <div className="space-y-2">
      {(priority || task.recurrence) && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-primary)]">
          {priority && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${priority.dot}`} />
              {priority.label}
            </span>
          )}
          {task.recurrence && (
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-2 py-1">
              <Repeat strokeWidth={1.75} aria-hidden="true" className="h-3 w-3" />
              {task.recurrence.interval > 1 ? 'متكررة' : FREQ_AR[task.recurrence.freq]}
            </span>
          )}
        </div>
      )}

      {task.notes && (
        <p className="whitespace-pre-wrap line-clamp-4 [overflow-wrap:anywhere] text-xs text-[var(--text-primary)]">
          <LinkifiedText text={task.notes} />
        </p>
      )}

      {task.subtasks.length > 0 && (
        <ul aria-label="المهام الفرعية">
          {task.subtasks.map((s) => (
            <li key={s.id}>
              <button
                type="button" role="checkbox" aria-checked={s.done} onClick={() => toggleSubtask(s.id)}
                className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 text-start text-xs"
              >
                {s.done
                  ? <CheckCircle2 strokeWidth={1.75} aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--dr-success)]" />
                  : <Circle strokeWidth={1.75} aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />}
                <span className={`min-w-0 [overflow-wrap:anywhere] ${s.done ? 'text-[var(--text-muted)] line-through' : 'text-[var(--text-primary)]'}`}>{s.title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <AllowOverlapRow checked={Boolean(task.allowOverlap)} onChange={(next) => store.patch(task.id, { allowOverlap: next || undefined })} />
    </div>
  );
};
