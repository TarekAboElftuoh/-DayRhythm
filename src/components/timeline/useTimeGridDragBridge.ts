import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import type { DayYMapper } from './dayYMapper';
import { PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import { computeDragDisplacement, snapTo5, type GridStructure } from './timeGridLayout';
import {
  MIN_DURATION_MIN,
  normalizeLockedIntervals,
  resolveMoveClamped,
  resolveResizeClamped,
} from './timelineCollision';

export function useTimeGridDragBridge({
  placedBlocks,
  hardLockedBlocks,
  yMap,
  liveStructureRef,
  frozenStructureRef,
  handleCommitDrag,
  onSelectActiveItem,
}: {
  placedBlocks: DayTimelinePlacedItem[];
  hardLockedBlocks: DayTimelineLockedBlock[];
  yMap: DayYMapper;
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

  // One snap for both the live preview and the commit, so the drop lands exactly where it was shown.
  const snapDrop = useCallback(
    (next: { startMin: number; durationMin: number }) => {
      const locked = normalizeLockedIntervals(hardLockedBlocks);
      const snappedDur = Math.max(MIN_DURATION_MIN, snapTo5(next.durationMin));
      const moved = resolveMoveClamped(next.startMin, snappedDur, next.startMin, locked, 5, next.startMin, 0);
      const resized = resolveResizeClamped(moved.startMin, snappedDur, snappedDur, locked, 5);
      return { startMin: moved.startMin, durationMin: resized.durationMin };
    },
    [hardLockedBlocks]
  );

  // Siblings pushed by a move. A resize, or a drop back on the original start, pushes nothing.
  const displacedBy = useCallback(
    (item: DayTimelinePlacedItem, drop: { startMin: number; durationMin: number }) =>
      drop.startMin === item.startMin
        ? []
        : computeDragDisplacement(item.id, drop.startMin, drop.durationMin, placedBlocks, hardLockedBlocks),
    [placedBlocks, hardLockedBlocks]
  );

  const commitSnapped = useCallback(
    async (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => {
      const drop = snapDrop(next);
      // A resize changes the duration; it never pushes, even when snapping nudges an off-grid start.
      const isMove = next.durationMin === Math.max(MIN_DURATION_MIN, item.durationMin);
      const pushed = isMove ? displacedBy(item, drop) : [];
      // Siblings first: the dragged item's own undo entry and habit toast end up on top.
      await Promise.all([
        ...pushed.map((d) => handleCommitDrag(d.item, { startMin: d.startMin, durationMin: d.item.durationMin })),
        handleCommitDrag(item, isMove ? { ...drop, durationMin: item.durationMin } : drop),
      ]);
    },
    [snapDrop, displacedBy, handleCommitDrag]
  );

  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: commitSnapped,
      pxPerMin: PX_PER_MIN,
      // Drag uses the grid's own mapper, so pointer Y stays in step across compressed gaps and sleep.
      yScale,
      // Drags snap magnetically to 5 min, matching what gets committed.
      tickStepMin: 5,
      onDragStart: () => {
        frozenStructureRef.current = liveStructureRef.current;
      },
      onDragEnd: () => {
        frozenStructureRef.current = null;
      },
    });

  if (dragState?.hasMoved) anchorMinRef.current = dragState.startMin;

  // Derived from dragState, so Escape / pointercancel revert the preview with no extra bookkeeping.
  const shiftById = useMemo(() => {
    if (!dragState?.hasMoved || dragState.mode !== 'move') return null;
    const pushed = displacedBy(dragState.item, snapDrop(dragState));
    return new Map(pushed.map((d) => [d.item.id, yMap.minToY(d.startMin) - yMap.minToY(d.item.startMin)]));
  }, [dragState, snapDrop, displacedBy, yMap]);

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
    shiftById,
    stableStartMove,
    stableStartResize,
    stablePointerMove,
    stablePointerEnd,
    handleSelectActive,
  };
}
