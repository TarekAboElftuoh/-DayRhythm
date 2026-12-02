import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { motion, useTransform } from 'framer-motion';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelineModel, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { FreeGapSlot } from './FreeGapSlot';
import { TimeBlockCard, type DockedSystemView } from './TimeBlockCard';
import { TimeGridHeader } from './TimeGridHeader';
import { buildFocusTicks, TimeGridDragPreview, TimeGridHourLines, TimeGridNowLine, TimeGridRuler, type FocusTick } from './TimeGridLayers';
import { assignColumns, splitSystemSlices } from './timelineColumns';
import { isSystemBlockId } from '../../engines/rhythm/timelineTypes';
import { createDayYMapper, SLEEP_CAP_PX } from './dayYMapper';
import { isBackgroundTimelineItem, type BackgroundGridItem } from './types';
import { PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import { clampVisualSliceToLocked, type VisualLockedBound } from './timelineCollision';
import { buildGridStructure, buildSpans, MINUTES_PER_DAY, overlapsRange, type GridStructure } from './timeGridLayout';
import { FOCUS_DOM_KEY, useTimeGridFocus } from './useTimeGridFocus';

/** Time-scale multiplier while a block is being dragged in the grid. */
const DRAG_ZOOM = 3;
const EMPTY_TICKS: FocusTick[] = [];
const isBackgroundLockedBlock = (blk: DayTimelineLockedBlock): boolean => isSystemBlockId(blk.id);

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
}

export const TimeGrid: React.FC<TimeGridProps> = ({
  model,
  language,
  nowMinutes,
  showBackgroundEvents: controlledShowBg,
  onToggleBackgroundEvents,
  onSelectFreeGap,
  onSelectActiveItem,
  onCommitDragOrResize,
}) => {
  const [internalShowBg, setInternalShowBg] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const showBackgroundEvents = controlledShowBg ?? internalShowBg;
  const toggleInternalBg = useCallback(() => setInternalShowBg((prev) => !prev), []);
  const toggleBg = onToggleBackgroundEvents ?? toggleInternalBg;
  const [optimisticOverrides, setOptimisticOverrides] = useState<
    Record<string, { startMin: number; durationMin: number }>
  >({});

  const [vh, setVh] = useState<number>(() => (typeof window !== 'undefined' ? window.innerHeight : 800));
  useEffect(() => {
    const onResize = () => setVh(window.innerHeight);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Latest commit per item id. An older commit that resolves late must not clear a newer override.
  const commitSeqRef = useRef<Record<string, number>>({});
  const handleCommitDrag = useCallback(async (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => {
    const seq = (commitSeqRef.current[item.id] ?? 0) + 1;
    commitSeqRef.current[item.id] = seq;
    // A move invalidates any pending snooze re-alert scheduled for the previous time.
    cancelSnoozeTimersForTarget({ blockId: item.scheduleBlockId ?? item.id, taskId: item.googleTaskId });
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

  const { zoom, zoomMV, animateZoom, focusRange, expandT, expandMV, ticksVisible, toggleGap, collapseRef } = useTimeGridFocus(rootRef, onSelectFreeGap);
  const zoomScaleY = useTransform(zoomMV, (z) => z / zoom);
  const expandScaleY = useTransform(expandMV, [0, 1], [0.18, 1]);

  // Structure is memoized on its real inputs, so its identity only changes when the grid's shape does.
  // While a block is being dragged the structure is frozen to its drag-start snapshot, so the gap
  // the dragged block sits in does not reflow under the finger.
  const liveStructure = useMemo(
    () => buildGridStructure(hardLockedBlocks, model.placedBlocks, optimisticOverrides),
    [hardLockedBlocks, model.placedBlocks, optimisticOverrides]
  );
  const liveStructureRef = useRef(liveStructure);
  liveStructureRef.current = liveStructure;
  const frozenStructureRef = useRef<GridStructure | null>(null);
  const structure = frozenStructureRef.current ?? liveStructure;

  const yMap = useMemo(
    () =>
      createDayYMapper(
        hardLockedBlocks,
        PX_PER_MIN * zoom,
        SLEEP_CAP_PX * zoom,
        buildSpans(structure, focusRange, expandT, zoom, vh)
      ),
    [hardLockedBlocks, zoom, structure, focusRange, expandT, vh]
  );

  // Remember the minute under the finger so zoom transitions can keep it on screen.
  const anchorMinRef = useRef<number | null>(null);
  const yScale = useMemo(
    () => ({
      minToY: (m: number) => yMap.minToY(m) * (zoomMV.get() / zoom),
      yToMin: (y: number) => yMap.yToMin(y / (zoomMV.get() / zoom)),
    }),
    [yMap, zoom, zoomMV]
  );

  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: handleCommitDrag,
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
  const gridHeightPx = yMap.gridHeightPx;

  const clampedNow = ((Math.round(nowMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const nowTopPx = yMap.minToY(clampedNow);

  const bgItems = useMemo<BackgroundGridItem[]>(() => [
    ...model.lockedBlocks.filter(isBackgroundLockedBlock).map((b) => ({ id: b.id, title: b.titleAr, emoji: b.emoji, startMin: b.startMin, endMin: b.endMin, durationMin: b.durationMin, subtitleAr: b.subtitleAr })),
    ...model.placedBlocks.filter(isBackgroundTimelineItem).map((p) => ({ id: p.id, title: p.title, emoji: p.emoji, startMin: p.startMin, endMin: p.endMin, durationMin: p.durationMin, subtitleAr: p.subtitleAr })),
  ], [model.lockedBlocks, model.placedBlocks]);

  const bgSlices = useMemo(
    () => (showBackgroundEvents ? yMap.mapSlices(bgItems.map((b) => ({ startMin: b.startMin, endMin: b.endMin, key: `bg-${b.id}`, data: b }))) : []),
    [showBackgroundEvents, bgItems, yMap]
  );
  const lockedSlices = useMemo(
    () => yMap.mapSlices(hardLockedBlocks.map((blk) => ({ startMin: blk.startMin, endMin: blk.endMin, key: blk.id, data: blk }))),
    [hardLockedBlocks, yMap]
  );
  const lockedBounds = useMemo<VisualLockedBound[]>(
    () => lockedSlices.map((s) => ({ startMin: s.startMin, endMin: s.endMin, topPx: s.topPx, bottomPx: s.topPx + s.heightPx })),
    [lockedSlices]
  );
  const activeSlices = useMemo(
    () =>
      model.placedBlocks.filter((item) => !isBackgroundTimelineItem(item)).flatMap((item) => {
        const ov = optimisticOverrides[item.id];
        const startMin = ov ? ov.startMin : item.startMin;
        const durationMin = ov ? ov.durationMin : item.durationMin;
        const endMin = startMin + durationMin;
        const eff = ov ? { ...item, startMin, endMin, durationMin } : item;
        // Zero-duration day tasks get a render-only 15-min span so they stay visible/tappable (data keeps durationMin 0).
        const visualEnd = item.dayTaskId ? startMin + 15 : endMin;
        return yMap.mapSlices([{ startMin, endMin: visualEnd, key: item.id, data: eff }])
          .map((sl) => (item.dayTaskId ? sl : { ...sl, ...clampVisualSliceToLocked(sl.startMin, sl.endMin, sl.topPx, sl.heightPx, lockedBounds, gridHeightPx) }));
      }),
    [model.placedBlocks, optimisticOverrides, lockedBounds, gridHeightPx, yMap]
  );
  // System events never take a user lane: envelopes dock inside their host card (full width kept),
  // the rest (partial or comparable overlap) share lanes with user events as puzzle pieces.
  const systemSplit = useMemo(() => splitSystemSlices(bgSlices, activeSlices), [bgSlices, activeSlices]);
  const columnSlots = useMemo(
    () => assignColumns([...systemSplit.pooled, ...activeSlices].map((s) => ({ key: s.key, topPx: s.topPx, heightPx: s.heightPx }))),
    [systemSplit, activeSlices]
  );
  const dockedSystemsByKey = useMemo(() => {
    const map = new Map<string, DockedSystemView[]>();
    for (const [key, list] of systemSplit.docked) {
      map.set(
        key,
        list.map((d) => ({
          key: d.slice.key,
          item: d.slice.data,
          relTopPx: d.relTopPx,
          isNow: clampedNow >= d.slice.startMin && clampedNow < d.slice.endMin,
        }))
      );
    }
    return map;
  }, [systemSplit.docked, clampedNow]);

  // Adaptive ruler inside the expanded range: ≥4h hourly + :30 minors, 1.5–4h hourly + 15/30 minors,
  // shorter gaps every 5 min with 15-min labels. Aligned to the clock, not to the range's start.
  const focusTicks = useMemo(() => buildFocusTicks(focusRange), [focusRange]);
  const activeTicks = ticksVisible ? focusTicks : EMPTY_TICKS;

  // Gaps inside the expanded range are replaced by the range's own slot, so they are not drawn twice.
  const gapSlices = useMemo(
    () =>
      yMap.mapSlices(
        structure.gaps
          .filter((gap) => !overlapsRange(focusRange, gap.startMin, gap.endMin))
          .map((gap) => ({ startMin: gap.startMin, endMin: gap.endMin, key: `gap-${gap.startMin}-${gap.endMin}`, data: gap }))
      ),
    [structure, focusRange, yMap]
  );
  const anchorOriginY = anchorMinRef.current !== null ? yMap.minToY(anchorMinRef.current) : 0;

  return (
    <section
      ref={rootRef}
      dir="rtl"
      aria-label={language === 'ar' ? 'الشبكة الزمنية ٢٤ ساعة' : '24h Time Grid'}
      className="rounded-2xl border border-[#7FFFD4]/20 bg-[#000000] overflow-hidden"
    >
      <TimeGridHeader
        language={language}
        showBackgroundEvents={showBackgroundEvents}
        backgroundCount={bgItems.length}
        onToggleBackgroundEvents={toggleBg}
      />

      <motion.div
        style={{ scaleY: zoomScaleY, transformOrigin: `0 ${anchorOriginY}px` }}
        className="relative flex bg-[#000000] px-2 py-3"
      >
        <TimeGridRuler
          yMap={yMap}
          gridHeightPx={gridHeightPx}
          language={language}
          focusRange={focusRange}
          ticksVisible={ticksVisible}
          activeTicks={activeTicks}
        />

        <div className="relative flex-1 border-r border-white/10" style={{ height: `${gridHeightPx}px` }}>
          <TimeGridHourLines yMap={yMap} activeTicks={activeTicks} />

          {gapSlices.map((slice) => (
            <FreeGapSlot
              key={slice.key}
              gap={slice.data}
              topPx={slice.topPx}
              heightPx={slice.heightPx}
              language={language}
              onSelectGap={toggleGap}
            />
          ))}
          {focusRange && (
            <FreeGapSlot
              gap={focusRange}
              topPx={yMap.minToY(focusRange.startMin)}
              heightPx={yMap.minToY(focusRange.endMin) - yMap.minToY(focusRange.startMin)}
              language={language}
              dataGapKey={FOCUS_DOM_KEY}
              expanded
              expandScaleY={expandScaleY}
            />
          )}
          {systemSplit.pooled.map((slice) => (
            <TimeBlockCard key={slice.key} variant="background" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {lockedSlices.map((slice) => (
            <TimeBlockCard key={slice.key} variant="locked" block={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {activeSlices.map((slice) => (
            <TimeBlockCard
              key={slice.key} variant="active" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language}
              isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin}
              isDragging={Boolean(dragState?.hasMoved && dragState.item.id === slice.data.id)}
              dockedSystems={dockedSystemsByKey.get(slice.key)}
              onSelect={handleSelectActive}
              onMovePointerDown={stableStartMove} onResizePointerDown={stableStartResize}
              onPointerMove={stablePointerMove} onPointerEnd={stablePointerEnd}
            />
          ))}

          {dragState?.hasMoved && (
            <TimeGridDragPreview
              dragState={dragState}
              yMap={yMap}
              zoom={zoom}
              lockedBounds={lockedBounds}
              gridHeightPx={gridHeightPx}
              language={language}
            />
          )}

          <TimeGridNowLine nowTopPx={nowTopPx} clampedNow={clampedNow} language={language} />
        </div>
      </motion.div>
      {focusRange &&
        createPortal(
          <motion.button
            type="button"
            aria-label={language === 'ar' ? 'طيّ الفجوة' : 'Collapse gap'}
            onClick={() => collapseRef.current()}
            initial={{ opacity: 0, x: '-50%', y: 12 }}
            animate={{ opacity: 1, x: '-50%', y: 0 }}
            className="fixed bottom-6 left-1/2 z-[70] flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#7FFFD4]/50 bg-[#040B09]/95 text-[var(--dr-aqua)]"
          >
            <X strokeWidth={1.75} className="h-4 w-4" />
          </motion.button>,
          document.body
        )}
    </section>
  );
};
