import React from 'react';
import { EyeOff, Repeat } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import { formatPrayerAnchorAr } from '../../engines/rhythm/prayerAnchorResolver';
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
  const dateLabel = date === todayIso ? 'اليوم' : date === tomorrowIso ? 'بكرة' : date ? <bdi dir="ltr">{date.slice(5)}</bdi> : null;
  return (
    <span className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-xs text-[var(--text-muted)]">
      {showList && <span className="truncate rounded-full bg-white/[0.06] [html.theme-sun_&]:bg-black/[0.05] px-1.5">{task.listId}</span>}
      {date && (
        <span className="shrink-0 font-mono-tabular text-[var(--dr-aqua)]">
          {dateLabel}{time ? ` ${formatTime24To12h(time, 'ar')}` : ''}
        </span>
      )}
      {task.prayerAnchor && (
        <span className="shrink-0 rounded-full bg-[var(--dr-aqua)]/10 px-1.5 text-[var(--dr-aqua)]">
          {formatPrayerAnchorAr(task.prayerAnchor)}
        </span>
      )}
      {durationMin ? <span className="shrink-0"><bdi dir="ltr" className="font-mono-tabular">{durationMin}</bdi> د</span> : null}
      {task.recurrence && <Repeat strokeWidth={1.75} role="img" aria-label="متكررة" className="h-3 w-3 shrink-0" />}
      {task.gridVisibility === 'hidden' && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.06] [html.theme-sun_&]:bg-black/[0.05] px-1.5 text-[var(--text-muted)]">
          <EyeOff strokeWidth={1.75} className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>مخفية</span>
        </span>
      )}
      {task.gridVisibility === 'system' && (
        <span className="shrink-0 rounded-full bg-white/[0.06] [html.theme-sun_&]:bg-black/[0.05] px-1.5 text-[var(--text-muted)]">مع النظام</span>
      )}
      {!task.completed && (late > 0 || task.rolledOver) && (
        <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-1.5 text-amber-300 [html.theme-sun_&]:text-amber-700">
          {late > 0 ? <OverdueLabel days={late} /> : 'مُرحّلة'}
        </span>
      )}
    </span>
  );
};
