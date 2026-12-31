import React from 'react';
import { EyeOff, Repeat } from 'lucide-react';
import { formatTime24To12h } from '../../engines/prayer/formatting';
import { formatPrayerAnchorAr } from '../../engines/rhythm/prayerAnchorResolver';
import type { DayTask } from '../../types/rhythm/dayTask';
import { overdueDays } from './taskLenses';
import { formatDurationAr } from '../../engines/rhythm/constants';
import { formatArabicShortDate, parseIsoUtc } from '../medications/chartHelpers';
import { TimeText } from '../ui/TimeText';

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
  const dateLabel = date === todayIso ? 'اليوم' : date === tomorrowIso ? 'غدًا' : date ? formatArabicShortDate(parseIsoUtc(date)) : null;
  const showLate = !task.completed && (late > 0 || Boolean(task.rolledOver));
  const hasMore = Boolean(date || anchorLabel || durationMin || task.recurrence || task.gridVisibility || showLate);
  return (
    <span className="mt-1 flex min-w-0 items-center gap-x-2 overflow-hidden dr-phone-meta text-[13px] text-[var(--dr-ink-soft)]">
      {showList && (
        <span className="flex min-w-0 max-w-full gap-2">
          <span className="truncate">{task.listId}</span>
          {hasMore && <span aria-hidden="true">·</span>}
        </span>
      )}
      {date && (
        <span className="shrink-0 font-mono-tabular font-medium text-[var(--dr-ink-on-wash)]">
          {dateLabel}{time && <> <TimeText value={formatTime24To12h(time, 'ar')} /></>}
        </span>
      )}
      {anchorLabel && (
        <span className="shrink-0 text-[var(--dr-ink-on-wash)]">
          {anchorLabel.split(/(\d+)/).map((part, i) => (
            i % 2 ? <bdi dir="ltr" key={i}>{part}</bdi> : part
          ))}
        </span>
      )}
      {durationMin ? <bdi dir="rtl" className="shrink-0 font-mono-tabular">{formatDurationAr(durationMin)}</bdi> : null}
      {task.recurrence && <Repeat strokeWidth={1.75} role="img" aria-label="متكررة" className="h-3 w-3 shrink-0" />}
      {task.gridVisibility === 'hidden' && (
        <span className="inline-flex shrink-0 items-center gap-1">
          <EyeOff strokeWidth={1.75} className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>مخفية</span>
        </span>
      )}
      {task.gridVisibility === 'system' && (
        <span className="shrink-0">مع النظام</span>
      )}
      {showLate && (
        <span className="shrink-0 font-medium text-[var(--dr-warning-ink)]">
          {late > 0 ? <OverdueLabel days={late} /> : 'مُرحّلة'}
        </span>
      )}
    </span>
  );
};
