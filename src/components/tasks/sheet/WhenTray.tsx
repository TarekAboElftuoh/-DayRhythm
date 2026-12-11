import React, { useMemo } from 'react';
import type { AnchorLike } from '../../../engines/rhythm/dayTaskTimeline';
import type { TaskGridVisibility } from '../../../types/rhythm/dayTask';
import { TimeScrubTrack } from '../ScrubTracks';
import type { BusySpan } from '../taskScrub';
import { AnyDateRow } from './AnyDateRow';
import { GridVisibilityPills } from './GridVisibilityPills';
import { OverlapChip } from './OverlapChip';
import { taskSheetTokens } from './taskSheetTokens';

export interface WhenTrayProps {
  id: string;
  dates: string[];
  scheduledDate: string;
  scheduledTime: string;
  allowOverlap: boolean;
  gridVisibility: TaskGridVisibility;
  todayIso: string;
  editingTaskId?: string;
  anchors?: AnchorLike[];
  busy?: BusySpan[];
  onDateChange: (iso: string) => void;
  onTimeChange: (time: string) => void;
  onAllowOverlapChange: (next: boolean) => void;
  onGridVisibilityChange: (next: TaskGridVisibility) => void;
}

/** Date + time scrubbers inside the 28px-safe rail, grid visibility pills, and conditional overlap chip. */
export const WhenTray: React.FC<WhenTrayProps> = ({
  id,
  dates,
  scheduledDate,
  scheduledTime,
  allowOverlap,
  gridVisibility,
  todayIso,
  editingTaskId,
  anchors,
  busy,
  onDateChange,
  onTimeChange,
  onAllowOverlapChange,
  onGridVisibilityChange,
}) => {
  const visibleBusy = useMemo(() => {
    if (!busy || (scheduledDate && scheduledDate !== todayIso)) return undefined;
    return editingTaskId ? busy.filter((b) => b.id !== editingTaskId) : busy;
  }, [busy, scheduledDate, todayIso, editingTaskId]);

  return (
    <div className="space-y-2.5">
      <div className={`${taskSheetTokens.rail} space-y-2`}>
        <AnyDateRow
          id={id}
          dates={dates}
          value={scheduledDate}
          todayIso={todayIso}
          onChange={onDateChange}
        />
        <TimeScrubTrack
          value={scheduledTime}
          onChange={onTimeChange}
          anchors={anchors}
          busy={visibleBusy}
        />
      </div>
      {scheduledDate && (
        <GridVisibilityPills value={gridVisibility} onChange={onGridVisibilityChange} />
      )}
      {scheduledTime && gridVisibility !== 'hidden' && (
        <OverlapChip checked={allowOverlap} onChange={onAllowOverlapChange} />
      )}
    </div>
  );
};
