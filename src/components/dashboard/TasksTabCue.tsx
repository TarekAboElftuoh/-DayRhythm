import React from 'react';
import type { TaskTabCue } from '../tasks/taskViews';

interface TasksTabCueProps {
  cue: TaskTabCue;
  active: boolean;
}

/** Calm status cue on the المهام tab: count for today/overdue, quiet dot for tomorrow/week, else none. */
export const TasksTabCue: React.FC<TasksTabCueProps> = ({ cue, active }) => {
  if (cue.kind === 'none') return null;

  if (cue.kind === 'count') {
    return (
      <span
        className={`relative z-10 font-mono-tabular dr-phone-meta text-[11px] font-semibold transition-opacity ${
          active ? 'text-[var(--dr-aqua)]' : 'text-zinc-400 sun:text-[var(--text-muted)]'
        }`}
      >
        <bdi dir="ltr">{cue.count}</bdi>
      </span>
    );
  }

  if (cue.kind === 'tomorrow') {
    return (
      <span className="relative z-10 inline-flex items-center">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-300 sun:bg-amber-700 opacity-80 transition-opacity" />
        <span className="sr-only">مهمة غداً</span>
      </span>
    );
  }

  return (
    <span className="relative z-10 inline-flex items-center">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--dr-aqua)] opacity-70 transition-opacity" />
      <span className="sr-only">مهام هذا الأسبوع</span>
    </span>
  );
};
