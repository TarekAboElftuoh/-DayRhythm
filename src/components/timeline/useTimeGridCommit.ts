import { useCallback, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineModel, DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { DragMode } from '../../engines/rhythm/resizeClamp';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';

export interface TimeGridHandle {
  resolveExternalDrop: (
    item: DayTimelineUnplacedItem,
    clientX: number,
    clientY: number
  ) => { startMin: number; durationMin: number } | null;
  scrollToNow: () => void;
}

export interface TimeGridProps {
  model: DayTimelineModel;
  language: AppLanguage;
  nowMinutes: number;
  showBackgroundEvents?: boolean;
  onToggleBackgroundEvents?: () => void;
  onSelectFreeGap?: (gap: FreeWindow) => void;
  onSelectActiveItem?: (item: DayTimelinePlacedItem) => void;
  onCommitDragOrResize?: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; mode: DragMode }
  ) => Promise<void> | void;
  externalDrag?: { item: DayTimelineUnplacedItem; clientX: number; clientY: number } | null;
  gridHandleRef?: MutableRefObject<TimeGridHandle | null>;
  onFocusItem?: (itemId: string | null) => void;
  /** A future day (غداً): no now line or folded past gaps; cards edit only when handlers are passed. */
  futureDay?: boolean;
}

export function useTimeGridCommit(futureDay: boolean, onCommitDragOrResize: TimeGridProps['onCommitDragOrResize']) {
  const [optimisticOverrides, setOptimisticOverrides] = useState<
    Record<string, { startMin: number; durationMin: number }>
  >({});

  // Latest commit per item id. An older commit that resolves late must not clear a newer override.
  const commitSeqRef = useRef<Record<string, number>>({});
  const handleCommitDrag = useCallback(async (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; mode: DragMode }) => {
    const seq = (commitSeqRef.current[item.id] ?? 0) + 1;
    commitSeqRef.current[item.id] = seq;
    // A move invalidates any pending snooze re-alert scheduled for the previous time.
    if (!futureDay) cancelSnoozeTimersForTarget({ blockId: item.scheduleBlockId ?? item.id });
    setOptimisticOverrides((prev) => ({ ...prev, [item.id]: next }));
    try {
      await onCommitDragOrResize?.(item, next);
    } finally {
      if (commitSeqRef.current[item.id] === seq) {
        setOptimisticOverrides((prev) => {
          if (!(item.id in prev)) return prev;
          const copy = { ...prev };
          delete copy[item.id];
          return copy;
        });
      }
    }
  }, [onCommitDragOrResize, futureDay]);

  return { optimisticOverrides, handleCommitDrag };
}
