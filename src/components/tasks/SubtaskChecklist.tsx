import React from 'react';
import { m, useReducedMotion } from 'framer-motion';
import { CheckCircle2, Circle } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { DayTask } from '../../types/rhythm/dayTask';
import { orderSubtasksForDisplay, toggleSubtask } from '../dashboard/subtaskOps';
import { ArmedDeleteButton } from './ArmedDeleteButton';

export interface SubtaskChecklistProps {
  task: DayTask;
  onPatch: (id: string, changes: Partial<DayTask>) => void;
}

function formatSubtaskTime12h(ms: number): string {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '';
  const h24 = d.getHours();
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${h12}:${min} ${h24 >= 12 ? 'م' : 'ص'}`;
}

/** Inline checklist under TaskCard. Checking all subtasks intentionally never auto-completes the parent task. */
export const SubtaskChecklist: React.FC<SubtaskChecklistProps> = ({ task, onPatch }) => {
  const reduced = useReducedMotion();
  const ordered = orderSubtasksForDisplay(task.subtasks);

  if (ordered.length === 0) return null;

  const handleToggle = (subId: string) => {
    haptic('tick');
    onPatch(task.id, { subtasks: toggleSubtask(task.subtasks, subId) });
  };

  const handleDelete = (subId: string) => {
    onPatch(task.id, { subtasks: task.subtasks.filter((s) => s.id !== subId) });
  };

  return (
    <ul
      aria-label="المهام الفرعية"
      onPointerDown={(e) => e.stopPropagation()}
      className="divide-y divide-white/10 [html.theme-sun_&]:divide-[var(--sun-hairline)] border-t border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-1.5 py-1"
    >
      {ordered.map((sub) => {
        const doneTime = sub.done && sub.completedAt !== undefined ? formatSubtaskTime12h(sub.completedAt) : '';
        return (
          <m.li
            key={sub.id}
            layout={reduced ? false : 'position'}
            transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 38 }}
            className="flex items-center gap-1"
          >
            <button
              type="button"
              onClick={() => handleToggle(sub.id)}
              aria-label={sub.done ? `إعادة فتح ${sub.title}` : `إتمام ${sub.title}`}
              aria-pressed={sub.done}
              className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              {sub.done
                ? <CheckCircle2 strokeWidth={1.75} className="h-4 w-4 text-[var(--dr-success)]" aria-hidden="true" />
                : <Circle strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />}
            </button>

            <span
              className={`min-w-0 flex-1 truncate text-xs ${
                sub.done ? 'text-[var(--text-muted)] line-through opacity-60' : 'text-[var(--text-primary)]'
              }`}
            >
              {sub.title}
            </span>

            {doneTime && (
              <bdi dir="ltr" className="shrink-0 font-mono-tabular text-[11px] text-[var(--text-muted)] opacity-60">
                {doneTime}
              </bdi>
            )}

            <ArmedDeleteButton
              label={`حذف ${sub.title}`}
              onConfirm={() => handleDelete(sub.id)}
            />
          </m.li>
        );
      })}
    </ul>
  );
};
