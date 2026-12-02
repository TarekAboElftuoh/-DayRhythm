import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { m, useTransform } from 'framer-motion';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineModel, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { FreeGapSlot } from './FreeGapSlot';
import { TimeBlockCard } from './TimeBlockCard';
import { TimeGridHeader } from './TimeGridHeader';
import { TimeGridDragPreview, TimeGridHourLines, TimeGridNowLine, TimeGridRuler } from './TimeGridLayers';
import { createDayYMapper, SLEEP_CAP_PX } from './dayYMapper';
import { PX_PER_MIN } from './useTimelineDrag';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import { buildGridStructure, buildSpans, type GridStructure } from './timeGridLayout';
import { FOCUS_DOM_KEY, useTimeGridFocus } from './useTimeGridFocus';
import { isBackgroundLockedBlock, useTimeGridSlices } from './useTimeGridSlices';
import { useTimeGridDragBridge } from './useTimeGridDragBridge';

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

  const {
    dragState,
    anchorOriginY,
    stableStartMove,
    stableStartResize,
    stablePointerMove,
    stablePointerEnd,
    handleSelectActive,
  } = useTimeGridDragBridge({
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
  });

  const {
    gridHeightPx,
    clampedNow,
    nowTopPx,
    backgroundCount,
    lockedSlices,
    activeSlices,
    pooledBackgroundSlices,
    columnSlots,
    dockedSystemsByKey,
    activeTicks,
    gapSlices,
    gapSystemCounts,
  } = useTimeGridSlices({
    model,
    hardLockedBlocks,
    structure,
    yMap,
    nowMinutes,
    showBackgroundEvents,
    optimisticOverrides,
    focusRange,
    ticksVisible,
  });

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
        backgroundCount={backgroundCount}
        onToggleBackgroundEvents={toggleBg}
      />

      <m.div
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
          nowTopPx={nowTopPx}
          clampedNow={clampedNow}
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
              systemCount={gapSystemCounts.get(slice.key) ?? 0}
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
          {pooledBackgroundSlices.map((slice) => (
            <TimeBlockCard key={slice.key} variant="background" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {lockedSlices.map((slice) => (
            <TimeBlockCard
              key={slice.key}
              variant="locked"
              block={slice.data}
              topPx={slice.topPx}
              heightPx={slice.heightPx}
              sliceStartMin={slice.startMin}
              sliceEndMin={slice.endMin}
              isContinuation={slice.key.endsWith('-p2')}
              language={language}
              isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin}
            />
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
              hardLockedBlocks={hardLockedBlocks}
              language={language}
            />
          )}

          <TimeGridNowLine nowTopPx={nowTopPx} />
        </div>
      </m.div>
      {focusRange &&
        createPortal(
          <m.button
            type="button"
            aria-label={language === 'ar' ? 'طيّ الفجوة' : 'Collapse gap'}
            onClick={() => collapseRef.current()}
            initial={{ opacity: 0, x: '-50%', y: 12 }}
            animate={{ opacity: 1, x: '-50%', y: 0 }}
            className="fixed bottom-6 left-1/2 z-[70] flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#7FFFD4]/50 bg-[#040B09]/95 text-[var(--dr-aqua)]"
          >
            <X strokeWidth={1.75} className="h-4 w-4" />
          </m.button>,
          document.body
        )}
    </section>
  );
};
