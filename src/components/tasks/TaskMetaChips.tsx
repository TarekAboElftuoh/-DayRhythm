import React from 'react';
import { Repeat } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import type { DayTask } from '../../types/rhythm/dayTask';
import { overdueDays } from './taskLenses';

export const OverdueLabel: React.FC<{ days: number }> = ({ days }) => {
  if (days === 1) return <>متأخرة يوم</>;
  if (days === 2) return <>متأخرة يومين</>;
  return <>متأخرة <bdi dir="ltr">{days}</bdi> {days <= 10 ? 'أيام' : 'يوم'}</>;
};

export const TaskMetaChips: React.FC<{ task: DayTask; todayIso: string; tomorrowIso: string; showList: boolean }> = ({
  task, todayIso, tomorrowIso, showList,
}) => {
  const { scheduledDate: date, scheduledTime: time, durationMin } = task;
  const late = overdueDays(task, todayIso);
  const doneSubs = task.subtasks.filter((s) => s.done).length;
  const dateLabel = date === todayIso ? 'اليوم' : date === tomorrowIso ? 'بكرة' : date ? <bdi dir="ltr">{date.slice(5)}</bdi> : null;
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-xs text-zinc-500">
      {showList && <span className="truncate rounded-full bg-white/[0.06] px-1.5">{task.listId}</span>}
      {date && (
        <span className="shrink-0 font-mono-tabular text-[var(--dr-aqua)]">
          {dateLabel}{time ? ` ${formatTime24To12h(time, 'ar')}` : ''}
        </span>
      )}
      {durationMin ? <span className="shrink-0"><bdi dir="ltr" className="font-mono-tabular">{durationMin}</bdi> د</span> : null}
      {task.recurrence && <Repeat strokeWidth={1.75} role="img" aria-label="متكررة" className="h-3 w-3 shrink-0" />}
      {task.subtasks.length > 0 && <bdi dir="ltr" className="shrink-0 font-mono-tabular text-zinc-400">{doneSubs}/{task.subtasks.length}</bdi>}
      {!task.completed && (late > 0 || task.rolledOver) && (
        <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 text-amber-300">
          {late > 0 ? <OverdueLabel days={late} /> : 'مُرحّلة'}
        </span>
      )}
    </span>
  );
};
