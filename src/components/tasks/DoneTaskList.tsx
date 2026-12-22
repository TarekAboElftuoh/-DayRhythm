import React from 'react';
import { RotateCcw } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';
import type { DayTask } from '../../types/rhythm/dayTask';
import { ArmedDeleteButton } from './ArmedDeleteButton';
import { EmojiText } from '../EmojiText';
import { FluentEmoji } from '../FluentEmoji';
import { createdAtMs, formatStampAr } from './taskViews';
import { TimeText } from '../ui/TimeText';

export interface DoneTaskListProps {
  tasks: readonly DayTask[];
  onReopen: (task: DayTask) => void;
  onDelete: (task: DayTask) => void;
}

function renderStamp(ms: number, timeOnly = false): React.ReactNode {
  const formatted = formatStampAr(ms);
  if (!formatted) return null;
  const [date, time] = formatted.split(' · ');
  if (timeOnly) return <TimeText value={time} />;
  const [day, month] = date.split(' ');
  return <><bdi dir="ltr">{day}</bdi> {month} · <TimeText value={time} /></>;
}

/** Completed tasks view with creation/completion stamps, 44px reopen, 2-step safe delete, and 30d purge note. */
export const DoneTaskList: React.FC<DoneTaskListProps> = ({ tasks, onReopen, onDelete }) => (
  <div className="space-y-2">
    {tasks.map((task) => {
      const created = createdAtMs(task);
      const completed = task.completedAt;
      return (
        <div
          key={task.id}
          className="bg-well flex items-center gap-2 rounded-2xl border border-hairline px-3 py-2"
        >
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate dr-phone-body text-sm font-medium text-[var(--text-muted)] line-through">
              {task.emoji && <FluentEmoji emoji={task.emoji} size={15} className="align-[-2px] me-1" />}
              <EmojiText text={task.title} size={15} />
            </p>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 dr-phone-meta text-xs text-[var(--text-muted)]">
              {created !== null && (
                <span>أُضيفت {renderStamp(created)}</span>
              )}
              {completed !== undefined && (
                <span>أُنجزت {renderStamp(completed, created !== null && new Date(created).toDateString() === new Date(completed).toDateString())}</span>
              )}
            </div>
          </div>

          <button
            type="button"
            aria-label={`إعادة فتح ${task.title}`}
            title="إعادة فتح"
            onClick={() => { haptic('click'); onReopen(task); }}
            className="dr-press flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-hairline bg-well text-[var(--text-muted)] transition-colors hover:border-[var(--dr-aqua)] hover:text-[var(--dr-aqua)]"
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

    <p className="pt-2 text-center dr-phone-meta text-[11px] text-[var(--text-muted)]">
      تُحذف المهام المنجزة تلقائيًا بعد <bdi dir="ltr">30</bdi> يومًا
    </p>
  </div>
);
