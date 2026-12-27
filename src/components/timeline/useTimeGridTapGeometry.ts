import { useCallback, useMemo, type RefObject } from 'react';
import type { DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import type { DayYMapper } from './dayYMapper';
import { resolveMoveClamped, type LockedInterval } from './timelineCollision';
import { toPlacedFromUnplaced } from './types';
import type { ActiveTimelineDrag } from './useTimelineDrag';
import type { TimeGridProps } from './useTimeGridCommit';

/** Resolve pointer hits in the grid for both external drag previews and drops. */
export function useTimeGridTapGeometry(
  gridColumnRef: RefObject<HTMLDivElement | null>,
  yMap: DayYMapper,
  wallsOf: (item: DayTimelinePlacedItem) => LockedInterval[],
  externalDrag: TimeGridProps['externalDrag']
) {
  const resolveExternalSlot = useCallback(
    (item: DayTimelineUnplacedItem, clientX: number, clientY: number) => {
      const rect = gridColumnRef.current?.getBoundingClientRect();
      if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
      const rawStart = yMap.yToMin(clientY - rect.top);
      const durationMin = Math.max(1, Math.round(item.durationMin));
      const res = resolveMoveClamped(rawStart, durationMin, rawStart, wallsOf(toPlacedFromUnplaced(item, rawStart)), 5, rawStart, 0);
      return res.noSlot ? null : { startMin: res.startMin, durationMin, res };
    },
    [yMap, wallsOf]
  );

  const externalDragState = useMemo<ActiveTimelineDrag | null>(() => {
    if (!externalDrag) return null;
    const hit = resolveExternalSlot(externalDrag.item, externalDrag.clientX, externalDrag.clientY);
    if (!hit) return null;
    return {
      mode: 'move',
      item: toPlacedFromUnplaced(externalDrag.item, hit.startMin),
      startMin: hit.startMin,
      durationMin: hit.durationMin,
      hasMoved: true,
      skippedLocked: hit.res.skippedLocked,
      blockedInterval: hit.res.clampedAtBoundary ? (hit.res.blockingLocked ?? null) : null,
    };
  }, [externalDrag, resolveExternalSlot]);

  return { resolveExternalSlot, externalDragState };
}
