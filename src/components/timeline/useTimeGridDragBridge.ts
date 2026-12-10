import React, { useCallback, useLayoutEffect, useMemo, useRef } from 'react';
import type { DayTimelineLockedBlock, DayTimelineModel, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import type { DayYMapper } from './dayYMapper';
import { PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import type { GridStructure } from './timeGridLayout';
import { computeDragDisplacement } from './dragDisplacement';
import { edgesOf } from './dragMagnet';
import { resolveMoveClamped } from './timelineCollision';
import { mergedFlexiblePartners, overlapPartnerIds, wallsFor } from '../../engines/rhythm/gridWalls';
import { isReminderItem } from '../../engines/rhythm/reminderPins';
import { minResizeLength, resolveResizeClamped, type DragMode } from '../../engines/rhythm/resizeClamp';

type Drop = { startMin: number; durationMin: number; mode: DragMode };

export function useTimeGridDragBridge({
  model,
  hardLockedBlocks,
  yMap,
  liveStructureRef,
  frozenStructureRef,
  handleCommitDrag,
  onSelectActiveItem,
}: {
  model: DayTimelineModel;
  hardLockedBlocks: DayTimelineLockedBlock[];
  yMap: DayYMapper;
  liveStructureRef: React.MutableRefObject<GridStructure>;
  frozenStructureRef: React.MutableRefObject<GridStructure | null>;
  handleCommitDrag: (item: DayTimelinePlacedItem, next: Drop) => Promise<void>;
  onSelectActiveItem?: (item: DayTimelinePlacedItem) => void;
}) {
  const { placedBlocks } = model;
  // Remember the dragged start minute so post-drop structure unfreeze preserves scroll position.
  const anchorMinRef = useRef<number | null>(null);
  const yScale = useMemo(
    () => ({ minToY: yMap.minToY, yToMin: yMap.yToMin }),
    [yMap]
  );

  // One wall list per dragged item, shared by the drag, the commit, the preview and the pushes.
  // Cached only while a drag runs; the drop and everything outside a drag read fresh walls.
  const wallCacheRef = useRef<Map<string, ReturnType<typeof wallsFor>> | null>(null);
  const wallsOf = useCallback(
    (item: DayTimelinePlacedItem) => {
      const cached = wallCacheRef.current?.get(item.id);
      if (cached) return cached;
      const walls = wallsFor(item, model, hardLockedBlocks);
      wallCacheRef.current?.set(item.id, walls);
      return walls;
    },
    [model, hardLockedBlocks]
  );

  // One clamp for both the live preview and the commit, exact to the minute. A resize never moves the start.
  const snapDrop = useCallback(
    (item: DayTimelinePlacedItem, next: Drop): Drop => {
      const walls = wallsOf(item);
      if (next.mode === 'resize') {
        const resized = resolveResizeClamped(next.startMin, next.durationMin, next.durationMin, walls, 1, minResizeLength(item));
        return { ...next, durationMin: resized.durationMin };
      }
      const moved = resolveMoveClamped(next.startMin, next.durationMin, next.startMin, walls, 1, next.startMin, 0);
      return { startMin: moved.startMin, durationMin: next.durationMin, mode: 'move' };
    },
    [wallsOf]
  );

  // Siblings pushed by a move. A resize, a reminder, or a drop back on the original start pushes nothing.
  const displacedBy = useCallback(
    (item: DayTimelinePlacedItem, drop: Drop) =>
      drop.mode === 'resize' || drop.startMin === item.startMin || isReminderItem(item)
        ? []
        : computeDragDisplacement(
          item.id, drop.startMin, drop.durationMin, placedBlocks, hardLockedBlocks,
          wallsOf(item), overlapPartnerIds(item, placedBlocks), wallsOf
        ),
    [placedBlocks, hardLockedBlocks, wallsOf]
  );

  const commitSnapped = useCallback(
    async (item: DayTimelinePlacedItem, next: Drop) => {
      const drop = snapDrop(item, next);
      // Siblings first: the dragged item's own undo entry and habit toast end up on top.
      const merged = drop.mode === 'move' && drop.startMin !== item.startMin ? mergedFlexiblePartners(item, drop, placedBlocks) : [];
      await Promise.all([
        ...merged.map((p) => handleCommitDrag(p, { startMin: p.startMin, durationMin: p.durationMin, mode: 'move' })),
        ...displacedBy(item, drop).map((d) => handleCommitDrag(d.item, { startMin: d.startMin, durationMin: d.item.durationMin, mode: 'move' })),
        // A move keeps the item's own length (a point stays a point).
        handleCommitDrag(item, drop.mode === 'move' ? { ...drop, durationMin: item.durationMin } : drop),
      ]);
    },
    [snapDrop, displacedBy, handleCommitDrag, placedBlocks]
  );

  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      wallsFor: wallsOf,
      edgesFor: (item) => edgesOf(placedBlocks, item.id),
      onCommitDrag: commitSnapped,
      pxPerMin: PX_PER_MIN,
      // Drag uses the grid's own mapper, so pointer Y stays in step across compressed gaps and sleep.
      yScale,
      onDragStart: () => {
        wallCacheRef.current = new Map();
        frozenStructureRef.current = liveStructureRef.current;
      },
      onDragEnd: () => {
        wallCacheRef.current = null;
        frozenStructureRef.current = null;
      },
    });

  if (dragState?.hasMoved) anchorMinRef.current = dragState.startMin;

  // Derived from dragState, so Escape / pointercancel revert the preview with no extra bookkeeping.
  const shiftById = useMemo(() => {
    if (!dragState?.hasMoved || dragState.mode !== 'move') return null;
    const pushed = displacedBy(dragState.item, snapDrop(dragState.item, dragState));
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
    wallsOf,
    shiftById,
    stableStartMove,
    stableStartResize,
    stablePointerMove,
    stablePointerEnd,
    handleSelectActive,
  };
}
