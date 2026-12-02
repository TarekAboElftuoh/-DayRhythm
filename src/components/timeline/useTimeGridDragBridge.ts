import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { MotionValue } from 'framer-motion';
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

/** Time-scale multiplier while a block is being dragged in the grid. */
const DRAG_ZOOM = 3;

export function useTimeGridDragBridge({
  hardLockedBlocks,
  yMap,
  zoom,
  zoomMV,
  focusRange,
  animateZoom,
  liveStructureRef,
  frozenStructureRef,
  handleCommitDrag,
  onSelectActiveItem,
}: {
  hardLockedBlocks: DayTimelineLockedBlock[];
  yMap: DayYMapper;
  zoom: number;
  zoomMV: MotionValue<number>;
  focusRange: FreeWindow | null;
  animateZoom: (target: number, duration: number, onDone?: () => void) => void;
  liveStructureRef: React.MutableRefObject<GridStructure>;
  frozenStructureRef: React.MutableRefObject<GridStructure | null>;
  handleCommitDrag: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => Promise<void>;
  onSelectActiveItem?: (item: DayTimelinePlacedItem) => void;
}) {
  // Remember the minute under the finger so zoom transitions can keep it on screen.
  const anchorMinRef = useRef<number | null>(null);
  const yScale = useMemo(
    () => ({
      minToY: (m: number) => yMap.minToY(m) * (zoomMV.get() / zoom),
      yToMin: (y: number) => yMap.yToMin(y / (zoomMV.get() / zoom)),
    }),
    [yMap, zoom, zoomMV]
  );

  const commitSnapped = useCallback(
    (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => {
      const locked = normalizeLockedIntervals(hardLockedBlocks);
      const snappedDur = Math.max(MIN_DURATION_MIN, Math.round(next.durationMin / 5) * 5);
      const moved = resolveMoveClamped(next.startMin, snappedDur, next.startMin, locked, 5);
      const resized = resolveResizeClamped(moved.startMin, snappedDur, snappedDur, locked, 5);
      return handleCommitDrag(item, { startMin: moved.startMin, durationMin: resized.durationMin });
    },
    [hardLockedBlocks, handleCommitDrag]
  );

  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: commitSnapped,
      pxPerMin: PX_PER_MIN * zoom,
      // Drag uses the grid's own mapper, so pointer Y stays in step across compressed gaps and sleep.
      yScale,
      // Inside an expanded range the zoom is already the working scale: drag must not reset it.
      tickStepMin: focusRange ? 1 : undefined,
      onDragStart: () => {
        frozenStructureRef.current = liveStructureRef.current;
        if (!focusRange) animateZoom(DRAG_ZOOM, 0.18);
      },
      onDragEnd: () => {
        frozenStructureRef.current = null;
        if (!focusRange) animateZoom(1, 0.22, () => { anchorMinRef.current = null; });
        else anchorMinRef.current = null;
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

  // Scroll correction from the old mapper to the new one, measured at the anchor minute. Works for any
  // mapper shape (gaps, pills, sleep), not only the wake-linear one.
  const prevYMapRef = useRef(yMap);
  useLayoutEffect(() => {
    const prev = prevYMapRef.current;
    prevYMapRef.current = yMap;
    const min = anchorMinRef.current;
    if (prev === yMap || min === null) return;
    const delta = yMap.minToY(min) - prev.minToY(min);
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  }, [yMap]);

  const anchorOriginY = anchorMinRef.current !== null ? yMap.minToY(anchorMinRef.current) : 0;

  return {
    dragState,
    anchorOriginY,
    stableStartMove,
    stableStartResize,
    stablePointerMove,
    stablePointerEnd,
    handleSelectActive,
  };
}
