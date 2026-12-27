import React, { useMemo } from 'react';
import type { AnchorLike } from '../../../engines/rhythm/dayTaskTimeline';
import type { PrayerAnchorContext } from '../../../engines/rhythm/prayerAnchorResolver';
import type { TaskGridVisibility } from '../../../types/rhythm/dayTask';
import type { PrayerAnchor } from '../../../types/rhythm/waveOne';
import { TimeScrubTrack } from '../ScrubTracks';
import type { BusySpan } from '../taskScrub';
import { AnyDateRow } from './AnyDateRow';
import { GlassSelect } from '../../ui/GlassSelect';
import { OverlapChip } from './OverlapChip';
import { TaskPrayerAnchorPicker } from './TaskPrayerAnchorPicker';

const VISIBILITY_OPTIONS: ReadonlyArray<{ id: TaskGridVisibility; label: string }> = [
  { id: 'grid', label: 'على الشبكة' },
  { id: 'system', label: 'مع النظام' },
  { id: 'hidden', label: 'مخفية' },
];

export interface WhenTrayProps {
  id: string;
  dates: string[];
  scheduledDate: string;
  scheduledTime: string;
  prayerAnchor?: PrayerAnchor | null;
  prayerCtx?: PrayerAnchorContext;
  allowOverlap: boolean;
  gridVisibility: TaskGridVisibility;
  todayIso: string;
  editingTaskId?: string;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
  onDateChange: (iso: string) => void;
  onTimeChange: (time: string) => void;
  onPrayerAnchorChange?: (anchor: PrayerAnchor | null, resolvedTime24?: string) => void;
  onAllowOverlapChange: (next: boolean) => void;
  onGridVisibilityChange: (next: TaskGridVisibility) => void;
}

/** Date + time scrubbers inside the 28px-safe rail, prayer anchor picker, grid visibility pills, and conditional overlap chip. */
export const WhenTray: React.FC<WhenTrayProps> = ({
  id,
  dates,
  scheduledDate,
  scheduledTime,
  prayerAnchor,
  prayerCtx,
  allowOverlap,
  gridVisibility,
  todayIso,
  editingTaskId,
  anchors,
  busy,
  onDateChange,
  onTimeChange,
  onPrayerAnchorChange,
  onAllowOverlapChange,
  onGridVisibilityChange,
}) => {
  const visibleBusy = useMemo(() => {
    if (!busy || (scheduledDate && scheduledDate !== todayIso)) return undefined;
    return editingTaskId ? busy.filter((b) => b.id !== editingTaskId) : busy;
  }, [busy, scheduledDate, todayIso, editingTaskId]);

  const hasSchedule = Boolean(scheduledTime || prayerAnchor);

  return (
    <section aria-label="جدولة المهمة" className="min-w-0 space-y-3 py-3">
      <AnyDateRow
        id={id}
        dates={dates}
        value={scheduledDate}
        todayIso={todayIso}
        onChange={onDateChange}
      />
      {!prayerAnchor && (
        <TimeScrubTrack
          value={scheduledTime}
          onChange={onTimeChange}
          anchors={anchors}
          busy={visibleBusy}
        />
      )}
      {onPrayerAnchorChange && (
        <TaskPrayerAnchorPicker value={prayerAnchor} prayerCtx={prayerCtx} onChange={onPrayerAnchorChange} />
      )}
      {scheduledDate && (
        <div className="flex items-center justify-between gap-3">
          <span className="dr-phone-meta text-xs font-medium text-[var(--text-muted)]">الظهور</span>
          <GlassSelect
            label="الظهور"
            value={gridVisibility}
            options={VISIBILITY_OPTIONS}
            onChange={onGridVisibilityChange}
            className="min-w-36"
          />
        </div>
      )}
      {hasSchedule && gridVisibility !== 'hidden' && (
        <OverlapChip checked={allowOverlap} onChange={onAllowOverlapChange} />
      )}
    </section>
  );
};
