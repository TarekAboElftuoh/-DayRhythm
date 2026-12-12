import React from 'react';
import { RotateCcw } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { DayTask } from '../../types/rhythm/dayTask';
import { ArmedDeleteButton } from './ArmedDeleteButton';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { createdAtMs, formatStampAr } from './taskViews';

export interface DoneTaskListProps {
  tasks: readonly DayTask[];
  onReopen: (task: DayTask) => void;
  onDelete: (task: DayTask) => void;
}

/** Wraps numeric/time runs inside Arabic stamps with <bdi dir="ltr"> while preserving RTL Arabic words. */
function renderStamp(ms: number): React.ReactNode {
  const formatted = formatStampAr(ms);
  if (!formatted) return null;
  return formatted.split(/(\d+(?::\d+)?)/g).map((part, i) =>
    /^\d+(?::\d+)?$/.test(part)
      ? <bdi key={i} dir="ltr" className="font-mono-tabular">{part}</bdi>
      : <React.Fragment key={i}>{part}</React.Fragment>,
  );
}

/** Completed tasks view with creation/completion stamps, 44px reopen, 2-step safe delete, and 30d purge note. */
export const DoneTaskList: React.FC<DoneTaskListProps> = ({ tasks, onReopen, onDelete }) => (
  <div className="space-y-1.5">
    {tasks.map((task) => {
      const created = createdAtMs(task);
      const completed = task.completedAt;
      return (
        <div
          key={task.id}
          className="glass-card flex items-center gap-2 rounded-2xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-2"
        >
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="truncate text-sm font-medium text-[var(--text-muted)] line-through">
              {task.emoji && <FluentEmoji emoji={task.emoji} size={15} className="align-[-2px] me-1" />}
              <EmojiText text={task.title} size={15} />
            </p>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[var(--text-muted)]">
              {created !== null && (
                <span>أُضيفت {renderStamp(created)}</span>
              )}
              {completed !== undefined && (
                <span>أُنجزت {renderStamp(completed)}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label={`إعادة فتح ${task.title}`}
            title="إعادة فتح"
            onClick={() => { haptic('click'); onReopen(task); }}
            className="flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)] bg-black [html.theme-sun_&]:bg-[#ffffff] text-[var(--text-muted)] transition-colors hover:border-[var(--dr-aqua)] hover:text-[var(--dr-aqua)]"
          >
            <RotateCcw strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
          </button>

          <ArmedDeleteButton
            label={`حذف ${task.title}`}
            onConfirm={() => onDelete(task)}
          />
        </div>
      );
    })}

    <p className="pt-2 text-center text-[11px] text-[var(--text-muted)]">
      تُحذف المنجزة تلقائياً بعد ٣٠ يوماً
    </p>
  </div>
);
