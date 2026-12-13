import React from 'react';
import { EyeOff, Repeat } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import { formatPrayerAnchorAr } from '../../engines/rhythm/prayerAnchorResolver';
import type { DayTask } from '../../types/rhythm/dayTask';
import { overdueDays } from './taskLenses';

export const OverdueLabel: React.FC<{ days: number }> = ({ days }) => {
  if (days === 1) return <>متأخرة منذ يوم</>;
  if (days === 2) return <>متأخرة منذ يومين</>;
  return <>متأخرة منذ <bdi dir="ltr">{days}</bdi> {days <= 10 ? 'أيام' : 'يوم'}</>;
};

export const TaskMetaChips: React.FC<{ task: DayTask; todayIso: string; tomorrowIso: string; showList: boolean }> = ({
  task, todayIso, tomorrowIso, showList,
}) => {
  const { scheduledDate: date, scheduledTime: time, durationMin } = task;
  const late = overdueDays(task, todayIso);
  const anchorLabel = task.prayerAnchor ? formatPrayerAnchorAr(task.prayerAnchor) : null;
  const dateLabel = date === todayIso ? 'اليوم' : date === tomorrowIso ? 'غدًا' : date ? <bdi dir="ltr">{date.slice(5)}</bdi> : null;
  return (
    <span className="mt-1 flex min-w-0 items-center gap-1 overflow-hidden text-xs text-[var(--text-muted)]">
      {showList && <span className="truncate rounded-full bg-white/[0.06] [html.theme-sun_&]:bg-[var(--sun-hover)] px-1">{task.listId}</span>}
      {date && (
        <span className="shrink-0 font-mono-tabular text-[var(--dr-aqua)]">
          {dateLabel}{time && <> <bdi>{formatTime24To12h(time, 'ar')}</bdi></>}
        </span>
      )}
      {anchorLabel && (
        <span className="shrink-0 rounded-full bg-[var(--dr-aqua)]/10 px-1 text-[var(--dr-aqua)]">
          {anchorLabel.split(/(\d+)/).map((part, i) => (
            i % 2 ? <bdi dir="ltr" key={i}>{part}</bdi> : part
          ))}
        </span>
      )}
      {durationMin ? <span className="shrink-0"><bdi dir="ltr" className="font-mono-tabular">{durationMin}</bdi> د</span> : null}
      {task.recurrence && <Repeat strokeWidth={1.75} role="img" aria-label="متكررة" className="h-3 w-3 shrink-0" />}
      {task.gridVisibility === 'hidden' && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/[0.06] [html.theme-sun_&]:bg-[var(--sun-hover)] px-1 text-[var(--text-muted)]">
          <EyeOff strokeWidth={1.75} className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>مخفية</span>
        </span>
      )}
      {task.gridVisibility === 'system' && (
        <span className="shrink-0 rounded-full bg-white/[0.06] [html.theme-sun_&]:bg-[var(--sun-hover)] px-1 text-[var(--text-muted)]">مع النظام</span>
      )}
      {!task.completed && (late > 0 || task.rolledOver) && (
        <span className="shrink-0 rounded-full border border-amber-400/30 bg-amber-400/10 px-1 text-amber-300 [html.theme-sun_&]:text-amber-700">
          {late > 0 ? <OverdueLabel days={late} /> : 'مُرحّلة'}
        </span>
      )}
    </span>
  );
};
