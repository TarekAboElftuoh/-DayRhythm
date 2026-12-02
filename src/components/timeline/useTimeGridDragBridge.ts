import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import type { DayYMapper } from './dayYMapper';
import { PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import type { GridStructure } from './timeGridLayout';
import {
  MIN_DURATION_MIN,
  normalizeLockedIntervals,
  resolveMoveClamped,
  resolveResizeClamped,
} from './timelineCollision';

export function useTimeGridDragBridge({
  hardLockedBlocks,
  yMap,
  focusRange,
  liveStructureRef,
  frozenStructureRef,
  handleCommitDrag,
  onSelectActiveItem,
}: {
  hardLockedBlocks: DayTimelineLockedBlock[];
  yMap: DayYMapper;
  focusRange: FreeWindow | null;
  liveStructureRef: React.MutableRefObject<GridStructure>;
  frozenStructureRef: React.MutableRefObject<GridStructure | null>;
  handleCommitDrag: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => Promise<void>;
  onSelectActiveItem?: (item: DayTimelinePlacedItem) => void;
}) {
  // Remember the dragged start minute so post-drop structure unfreeze preserves scroll position.
  const anchorMinRef = useRef<number | null>(null);
  const yScale = useMemo(
    () => ({ minToY: yMap.minToY, yToMin: yMap.yToMin }),
    [yMap]
  );

  const commitSnapped = useCallback(
    (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => {
      const locked = normalizeLockedIntervals(hardLockedBlocks);
      const snappedDur = Math.max(MIN_DURATION_MIN, Math.round(next.durationMin / 5) * 5);
      const moved = resolveMoveClamped(next.startMin, snappedDur, next.startMin, locked, 5, next.startMin, 0);
      const resized = resolveResizeClamped(moved.startMin, snappedDur, snappedDur, locked, 5);
      return handleCommitDrag(item, { startMin: moved.startMin, durationMin: resized.durationMin });
    },
    [hardLockedBlocks, handleCommitDrag]
  );

  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: commitSnapped,
      pxPerMin: PX_PER_MIN,
      // Drag uses the grid's own mapper, so pointer Y stays in step across compressed gaps and sleep.
      yScale,
      // Inside an expanded range the expanded span is already fine-grained (1-min step).
      tickStepMin: focusRange ? 1 : undefined,
      onDragStart: () => {
        frozenStructureRef.current = liveStructureRef.current;
      },
      onDragEnd: () => {
        frozenStructureRef.current = null;
      },
    });

  if (dragState?.hasMoved) anchorMinRef.current = dragState.startMin;

  const dragApiRef = useRef({ startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed });
  dragApiRef.current = { startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed };
  const onSelectActiveRef = useRef(onSelectActiveItem);
  onSelectActiveRef.current = onSelectActiveItem;

  const stableStartMove = useCallback(
    (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem, fromHandle?: boolean) =>
      dragApiRef.current.startMove(e, item, fromHandle),
    []
  );
  const stableStartResize = useCallback(
    (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem) =>
      dragApiRef.current.startResize(e, item),
    []
  );
  const stablePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => dragApiRef.current.handlePointerMove(e), []);
  const stablePointerEnd = useCallback((e: React.PointerEvent<HTMLElement>) => dragApiRef.current.handlePointerEnd(e), []);
  const handleSelectActive = useCallback((item: DayTimelinePlacedItem) => {
    if (dragApiRef.current.consumeClickAllowed()) onSelectActiveRef.current?.(item);
  }, []);

  const prevYMapRef = useRef(yMap);
  useLayoutEffect(() => {
    const prev = prevYMapRef.current;
    prevYMapRef.current = yMap;
    const min = anchorMinRef.current;
    if (!dragState) anchorMinRef.current = null;
    if (prev === yMap || min === null) return;
    const delta = yMap.minToY(min) - prev.minToY(min);
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  }, [yMap, dragState]);

  return {
    dragState,
    stableStartMove,
    stableStartResize,
    stablePointerMove,
    stablePointerEnd,
    handleSelectActive,
  };
}
