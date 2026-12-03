import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineModel, DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { FreeGapSlot, STACKED_CONTENT_PX } from './FreeGapSlot';
import { TimeBlockCard } from './TimeBlockCard';
import { TimeGridHeader } from './TimeGridHeader';
import { TimeGridDragPreview, TimeGridHourLines, TimeGridNowLine, TimeGridRuler } from './TimeGridLayers';
import { JumpToNowChip } from './JumpToNowChip';
import { CollapseGridChip } from './CollapseGridChip';
import { createDayYMapper, SLEEP_CAP_PX } from './dayYMapper';
import type { ActiveTimelineDrag } from './useTimelineDrag';
import { MIN_DURATION_MIN, normalizeLockedIntervals, resolveMoveClamped } from './timelineCollision';
import { toPlacedFromUnplaced } from './types';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import {
  buildGridStructure,
  buildSpans,
  EXPANDED_ZOOM,
  freeLabelOffset,
  GRID_PX_PER_MIN,
  type GridStructure,
} from './timeGridLayout';
import { FOCUS_DOM_KEY, useTimeGridFocus, type GridFocusAnchorCallbacks } from './useTimeGridFocus';
import { useGridScale } from './useGridScale';
import { useGridScrollAnchor } from './useGridScrollAnchor';
import { isBackgroundLockedBlock, useTimeGridSlices } from './useTimeGridSlices';
import { useTimeGridDragBridge } from './useTimeGridDragBridge';

export interface TimeGridHandle {
  resolveExternalDrop: (
    item: DayTimelineUnplacedItem,
    clientX: number,
    clientY: number
  ) => { startMin: number; durationMin: number } | null;
  scrollToNow: () => void;
}

interface TimeGridProps {
  model: DayTimelineModel;
  language: AppLanguage;
  nowMinutes: number;
  showBackgroundEvents?: boolean;
  onToggleBackgroundEvents?: () => void;
  onSelectFreeGap?: (gap: FreeWindow) => void;
  onSelectActiveItem?: (item: DayTimelinePlacedItem) => void;
  onCommitDragOrResize?: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number }
  ) => Promise<void> | void;
  externalDrag?: { item: DayTimelineUnplacedItem; clientX: number; clientY: number } | null;
  gridHandleRef?: React.MutableRefObject<TimeGridHandle | null>;
  onFocusItem?: (itemId: string | null) => void;
  /** A future day (غداً): no now line or folded past gaps; cards edit only when handlers are passed. */
  futureDay?: boolean;
}

export const TimeGrid: React.FC<TimeGridProps> = ({
  model, language, nowMinutes, showBackgroundEvents: controlledShowBg, onToggleBackgroundEvents,
  onSelectFreeGap, onSelectActiveItem, onCommitDragOrResize, externalDrag, gridHandleRef, onFocusItem, futureDay = false,
}) => {
  const [internalShowBg, setInternalShowBg] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const gridColumnRef = useRef<HTMLDivElement>(null);
  const nowSentinelRef = useRef<HTMLDivElement>(null);
  const showBackgroundEvents = controlledShowBg ?? internalShowBg;
  const toggleInternalBg = useCallback(() => setInternalShowBg((prev) => !prev), []);
  const toggleBg = onToggleBackgroundEvents ?? toggleInternalBg;
  const [optimisticOverrides, setOptimisticOverrides] = useState<
    Record<string, { startMin: number; durationMin: number }>
  >({});

  const { vh, compactZoom } = useGridScale();
  const isDraggingRef = useRef(false);
  const anchorCallbacksRef = useRef<GridFocusAnchorCallbacks>({
    saveTapAnchor: () => {},
    saveCenterAnchor: () => {},
  });

  // Latest commit per item id. An older commit that resolves late must not clear a newer override.
  const commitSeqRef = useRef<Record<string, number>>({});
  const handleCommitDrag = useCallback(async (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => {
    const seq = (commitSeqRef.current[item.id] ?? 0) + 1;
    commitSeqRef.current[item.id] = seq;
    // A move invalidates any pending snooze re-alert scheduled for the previous time.
    if (!futureDay) cancelSnoozeTimersForTarget({ blockId: item.scheduleBlockId ?? item.id, taskId: item.googleTaskId });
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
  }, [onCommitDragOrResize]);

  const hardLockedBlocks = useMemo(() => model.lockedBlocks.filter((blk) => !isBackgroundLockedBlock(blk)), [model.lockedBlocks]);
  const normalizedLocked = useMemo(() => normalizeLockedIntervals(hardLockedBlocks), [hardLockedBlocks]);
  const { focusRange, ticksVisible, toggleGap, selectExpandedGap, collapseRef } = useTimeGridFocus(
    rootRef,
    anchorCallbacksRef,
    isDraggingRef
  );

  const zoom = focusRange ? EXPANDED_ZOOM : compactZoom;
  const wakePx = GRID_PX_PER_MIN * zoom;

  // While dragging, structure freezes to drag-start snapshot so the gap under the finger does not reflow.
  // Whole minutes, so the layout rebuilds at most once a minute.
  const foldNow = futureDay ? undefined : Math.floor(nowMinutes);
  const liveStructure = useMemo(
    () => buildGridStructure(hardLockedBlocks, model.placedBlocks, optimisticOverrides, foldNow, wakePx),
    [hardLockedBlocks, model.placedBlocks, optimisticOverrides, foldNow, wakePx]
  );
  const liveStructureRef = useRef(liveStructure);
  liveStructureRef.current = liveStructure;
  const frozenStructureRef = useRef<GridStructure | null>(null);
  const structure = frozenStructureRef.current ?? liveStructure;

  const yMap = useMemo(
    () => createDayYMapper(hardLockedBlocks, wakePx, SLEEP_CAP_PX, buildSpans(structure, focusRange, focusRange ? 1 : 0, zoom, vh)),
    [hardLockedBlocks, wakePx, structure, focusRange, zoom, vh]
  );

  anchorCallbacksRef.current = useGridScrollAnchor(gridColumnRef, yMap, focusRange, vh);

  const { dragState, shiftById, stableStartMove, stableStartResize, stablePointerMove, stablePointerEnd, handleSelectActive } =
    useTimeGridDragBridge({ placedBlocks: model.placedBlocks, hardLockedBlocks, yMap, liveStructureRef, frozenStructureRef, handleCommitDrag, onSelectActiveItem });
  isDraggingRef.current = Boolean(dragState);

  const resolveExternalSlot = useCallback(
    (item: DayTimelineUnplacedItem, clientX: number, clientY: number) => {
      const rect = gridColumnRef.current?.getBoundingClientRect();
      if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return null;
      const rawStart = yMap.yToMin(clientY - rect.top);
      const durationMin = Math.max(MIN_DURATION_MIN, Math.round(item.durationMin / 5) * 5);
      const res = resolveMoveClamped(rawStart, durationMin, rawStart, normalizedLocked, 5, rawStart, 0);
      return res.noSlot ? null : { startMin: res.startMin, durationMin, res };
    },
    [yMap, normalizedLocked]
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

  const activePreviewDrag = dragState?.hasMoved ? dragState : externalDragState;
  const blockedKey = activePreviewDrag?.blockedInterval
    ? `${activePreviewDrag.blockedInterval.start}-${activePreviewDrag.blockedInterval.end}`
    : null;
  const [flashInterval, setFlashInterval] = useState<{ start: number; end: number } | null>(null);
  useEffect(() => {
    if (!activePreviewDrag?.blockedInterval) return;
    setFlashInterval(activePreviewDrag.blockedInterval);
    const timer = window.setTimeout(() => setFlashInterval(null), 400);
    return () => window.clearTimeout(timer);
    // Re-trigger the border flash only when clamping onto a distinct locked boundary.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blockedKey]);

  const {
    gridHeightPx, clampedNow, nowTopPx, backgroundCount, lockedSlices, activeSlices,
    pooledBackgroundSlices, columnSlots, dockedSystemsByKey, activeTicks, gapSlices, gapSystemCounts,
  } = useTimeGridSlices({
    model, hardLockedBlocks, structure, yMap, nowMinutes: futureDay ? null : nowMinutes, showBackgroundEvents, optimisticOverrides, focusRange, ticksVisible,
  });

  const [nowOutOfView, setNowOutOfView] = useState(false);
  const [nowDirection, setNowDirection] = useState<'up' | 'down' | null>(null);
  useEffect(() => {
    const el = nowSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        setNowOutOfView(!entry.isIntersecting);
        setNowDirection(entry.isIntersecting ? null : entry.boundingClientRect.top < 0 ? 'up' : 'down');
      },
      { threshold: 0, rootMargin: '-56px 0px -48px 0px' }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [nowTopPx]);

  const scrollToNow = useCallback(() => {
    nowSentinelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  if (gridHandleRef) {
    gridHandleRef.current = {
      resolveExternalDrop: (item, x, y) => {
        const hit = resolveExternalSlot(item, x, y);
        return hit ? { startMin: hit.startMin, durationMin: hit.durationMin } : null;
      },
      scrollToNow,
    };
  }

  const focusTopPx = focusRange ? yMap.minToY(focusRange.startMin) : 0;
  const focusHeightPx = focusRange ? yMap.minToY(focusRange.endMin) - focusTopPx : 0;

  return (
    <section
      ref={rootRef} dir="rtl" aria-label={language === 'ar' ? 'الشبكة الزمنية ٢٤ ساعة' : '24h Time Grid'}
      style={{ overflowAnchor: 'none' }}
      onBlurCapture={(e) => {
        if (e.relatedTarget instanceof Node && !rootRef.current?.contains(e.relatedTarget)) onFocusItem?.(null);
      }}
      className="rounded-2xl border border-[#7FFFD4]/20 bg-[#000000] overflow-hidden"
    >
      <TimeGridHeader language={language} showBackgroundEvents={showBackgroundEvents} backgroundCount={backgroundCount} onToggleBackgroundEvents={toggleBg} />

      <div className="relative flex bg-[#000000] px-2 py-3">
        <TimeGridRuler
          yMap={yMap} gridHeightPx={gridHeightPx} language={language} focusRange={focusRange}
          ticksVisible={ticksVisible} activeTicks={activeTicks} nowTopPx={nowTopPx} clampedNow={clampedNow}
        />

        <div ref={gridColumnRef} className="relative flex-1 border-r border-white/10" style={{ height: `${gridHeightPx}px` }}>
          <TimeGridHourLines yMap={yMap} activeTicks={activeTicks} />

          {gapSlices.map((slice) => {
            const isCurrent = clampedNow >= slice.startMin && clampedNow < slice.endMin;
            return (
              <FreeGapSlot
                key={slice.key} gap={slice.data} topPx={slice.topPx} heightPx={slice.heightPx}
                folded={slice.data.folded} language={language} systemCount={gapSystemCounts.get(slice.key) ?? 0} onSelectGap={toggleGap}
                nowMin={isCurrent ? clampedNow : undefined}
                // 20px = the system pill height; the label starts below the now line and any pill on it.
                labelOffsetPx={freeLabelOffset(isCurrent ? nowTopPx - slice.topPx : 0, pooledBackgroundSlices.map((b) => b.topPx - slice.topPx), 20, STACKED_CONTENT_PX)}
              />
            );
          })}
          {focusRange && (
            <FreeGapSlot
              gap={focusRange} topPx={focusTopPx} heightPx={focusHeightPx} language={language}
              dataGapKey={FOCUS_DOM_KEY} expanded onSelectGap={(gap, tap) => selectExpandedGap(gap, tap, onSelectFreeGap)}
            />
          )}
          {pooledBackgroundSlices.map((slice) => (
            <TimeBlockCard key={slice.key} variant="background" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {lockedSlices.map((slice) => (
            <TimeBlockCard
              key={slice.key} variant="locked" block={slice.data} topPx={slice.topPx} heightPx={slice.heightPx}
              sliceStartMin={slice.startMin} sliceEndMin={slice.endMin} isContinuation={slice.key.endsWith('-p2')}
              language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin}
              isBlockedFlash={Boolean(flashInterval && slice.startMin < flashInterval.end && flashInterval.start < slice.endMin)}
            />
          ))}
          {activeSlices.map((slice) => (
            <div key={slice.key} className="contents" data-timeline-item-id={slice.data.id} onFocusCapture={() => onFocusItem?.(slice.data.id)}>
              <TimeBlockCard
                variant="active" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language}
                isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin}
                isDragging={Boolean(dragState?.hasMoved && dragState.item.id === slice.data.id)}
                shiftPx={shiftById && dragState?.item.id !== slice.data.id ? (shiftById.get(slice.data.id) ?? 0) : undefined}
                dockedSystems={dockedSystemsByKey.get(slice.key)} onSelect={futureDay && !onSelectActiveItem ? undefined : handleSelectActive}
                onMovePointerDown={futureDay && !onCommitDragOrResize ? undefined : stableStartMove} onResizePointerDown={futureDay && !onCommitDragOrResize ? undefined : stableStartResize}
                onPointerMove={stablePointerMove} onPointerEnd={stablePointerEnd}
              />
            </div>
          ))}

          {activePreviewDrag && (
            <TimeGridDragPreview dragState={activePreviewDrag} yMap={yMap} hardLockedBlocks={hardLockedBlocks} language={language} />
          )}

          {!futureDay && (
            <>
              <div ref={nowSentinelRef} style={{ top: `${nowTopPx}px` }} aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px" />
              <TimeGridNowLine nowTopPx={nowTopPx} />
            </>
          )}
        </div>
      </div>

      <CollapseGridChip visible={focusRange !== null} nowChipVisible={nowOutOfView} language={language} onCollapse={() => collapseRef.current()} />
      <JumpToNowChip visible={nowOutOfView} direction={nowDirection} language={language} onJump={scrollToNow} />
    </section>
  );
};
