import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { glassSurface } from '../ui/sheetTokens';
import type { FreeWindow } from '../../types/dayrhythm';
import { scrollGapIntoView } from './scrollGapIntoView';
import { FreeGapSlot, STACKED_CONTENT_PX } from './FreeGapSlot';
import { TimeBlockCard } from './TimeBlockCard';
import { TimeGridDragPreview, TimeGridHourLines, TimeGridNowLine, TimeGridRuler } from './TimeGridLayers';
import { JumpToNowChip } from './JumpToNowChip';
import { CollapseGridChip } from './CollapseGridChip';
import { createDayYMapper, SLEEP_CAP_PX } from './dayYMapper';
import { OverlapSeams } from './OverlapSeam';
import { PuzzleMore } from './PuzzleMore';
import { ReminderPins } from './ReminderPin';
import { useTimeGridCommit, type TimeGridProps } from './useTimeGridCommit';
import {
  buildGridStructure,
  buildSpans,
  EXPANDED_ZOOM,
  freeLabelOffset,
  GRID_PX_PER_MIN,
  type GridStructure,
} from './timeGridLayout';
import { FOCUS_DOM_KEY, useTimeGridFocus, type GridFocusAnchorCallbacks } from './useTimeGridFocus';
import { useBoundaryFlash, useNowVisibility } from './useTimeGridIndicators';
import { useGridScale } from './useGridScale';
import { SYSTEM_PILL_PX } from './collapseGapSystemSlices';
import { useGridScrollAnchor } from './useGridScrollAnchor';
import { isBackgroundLockedBlock, useTimeGridSlices } from './useTimeGridSlices';
import { useTimeGridDragBridge } from './useTimeGridDragBridge';
import { useTimeGridTapGeometry } from './useTimeGridTapGeometry';
import { useTimeGridFlip } from './useTimeGridFlip';

export type { TimeGridHandle } from './useTimeGridCommit';

export const TimeGrid: React.FC<TimeGridProps> = ({
  model, language, nowMinutes, showBackgroundEvents: controlledShowBg,
  onSelectFreeGap, onSelectActiveItem, onCommitDragOrResize, externalDrag, gridHandleRef, onFocusItem, futureDay = false,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const gridColumnRef = useRef<HTMLDivElement>(null);
  const nowSentinelRef = useRef<HTMLDivElement>(null);
  const showBackgroundEvents = controlledShowBg ?? false;
  const { optimisticOverrides, handleCommitDrag } = useTimeGridCommit(futureDay, onCommitDragOrResize);

  const { vh, compactZoom, pillFloorPx, pillMaxMin } = useGridScale();
  const isDraggingRef = useRef(false);
  const anchorCallbacksRef = useRef<GridFocusAnchorCallbacks>({
    saveTapAnchor: () => {},
    saveCenterAnchor: () => {},
  });

  const hardLockedBlocks = useMemo(() => model.lockedBlocks.filter((blk) => !isBackgroundLockedBlock(blk)), [model.lockedBlocks]);
  const { focusRange, ticksVisible, toggleGap, selectExpandedGap, collapseRef } = useTimeGridFocus(
    rootRef,
    anchorCallbacksRef,
    isDraggingRef
  );
  const selectFocusedGap = useCallback(
    (gap: FreeWindow, tap?: Parameters<typeof selectExpandedGap>[1]) => selectExpandedGap(gap, tap, onSelectFreeGap),
    [selectExpandedGap, onSelectFreeGap]
  );

  const zoom = focusRange ? EXPANDED_ZOOM : compactZoom;
  const wakePx = GRID_PX_PER_MIN * zoom;

  // While dragging, structure freezes to drag-start snapshot so the gap under the finger does not reflow.
  // Whole minutes, so the layout rebuilds at most once a minute.
  const foldNow = futureDay ? undefined : Math.floor(nowMinutes);
  const liveStructure = useMemo(
    () => buildGridStructure(hardLockedBlocks, model.placedBlocks, optimisticOverrides, foldNow, wakePx, pillFloorPx, pillMaxMin),
    [hardLockedBlocks, model.placedBlocks, optimisticOverrides, foldNow, wakePx, pillFloorPx, pillMaxMin]
  );
  const liveStructureRef = useRef(liveStructure);
  liveStructureRef.current = liveStructure;
  const frozenStructureRef = useRef<GridStructure | null>(null);
  const structure = frozenStructureRef.current ?? liveStructure;

  const yMap = useMemo(
    () => createDayYMapper(hardLockedBlocks, wakePx, SLEEP_CAP_PX, buildSpans(structure, focusRange, focusRange ? 1 : 0, zoom, vh)),
    [hardLockedBlocks, wakePx, structure, focusRange, zoom, vh]
  );

  anchorCallbacksRef.current = useGridScrollAnchor(gridColumnRef, yMap, focusRange);

  const { dragState, wallsOf, shiftById, stableStartMove, stableStartResize, stablePointerMove, stablePointerEnd, handleSelectActive } =
    useTimeGridDragBridge({ model, hardLockedBlocks, yMap, liveStructureRef, frozenStructureRef, handleCommitDrag, onSelectActiveItem });
  isDraggingRef.current = Boolean(dragState);

  const { resolveExternalSlot, externalDragState } = useTimeGridTapGeometry(gridColumnRef, yMap, wallsOf, externalDrag);

  const activePreviewDrag = dragState?.hasMoved ? dragState : externalDragState;
  const flashInterval = useBoundaryFlash(activePreviewDrag?.blockedInterval);

  const {
    gridHeightPx, clampedNow, nowTopPx, lockedSlices, activeSlices,
    cardPieces, systemCards, more, hidden, reserve, columnSlots, dockedSystemsByKey, activeTicks, gapSlices, gapSystemCounts, reminderGroups,
  } = useTimeGridSlices({
    model, hardLockedBlocks, structure, yMap, nowMinutes: futureDay ? null : nowMinutes, showBackgroundEvents, optimisticOverrides, focusRange, ticksVisible,
  });

  useTimeGridFlip(gridColumnRef, Boolean(dragState), [yMap, gapSlices, lockedSlices, activeSlices, systemCards]);

  const { nowOutOfView, nowDirection, scrollToNow } = useNowVisibility(nowSentinelRef, nowTopPx);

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
  const focusGeomRef = useRef({ topPx: focusTopPx, heightPx: focusHeightPx });
  focusGeomRef.current = { topPx: focusTopPx, heightPx: focusHeightPx };

  // After a gap expands, bring it into view using layout coords (immune to child FLIP translate).
  useEffect(() => {
    if (!focusRange) return;
    const id = requestAnimationFrame(() => {
      const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
      const { topPx, heightPx } = focusGeomRef.current;
      scrollGapIntoView(gridColumnRef.current, topPx, heightPx, reduce);
    });
    return () => cancelAnimationFrame(id);
  }, [focusRange]);

  // A two-line row counts as two pills, so a free-gap label steps below both lines.
  const pillTops = useMemo(() => systemCards.flatMap(({ slice }) => (slice.heightPx > SYSTEM_PILL_PX ? [slice.topPx, slice.topPx + SYSTEM_PILL_PX] : [slice.topPx])), [systemCards]);
  const foldedRanges = useMemo(() => gapSlices.filter((s) => s.data.folded), [gapSlices]);

  return (
    <section
      ref={rootRef} dir="rtl" aria-label={language === 'ar' ? 'الشبكة الزمنية 24 ساعة' : '24h Time Grid'}
      style={{ overflowAnchor: 'none' }}
      onBlurCapture={(e) => {
        if (e.relatedTarget instanceof Node && !rootRef.current?.contains(e.relatedTarget)) onFocusItem?.(null);
      }}
      className={`rounded-2xl border overflow-x-clip ${glassSurface}`}
    >
      <div className="sticky top-[calc(var(--topbar-h,56px)+8px)] z-40 pointer-events-none flex h-0 items-start justify-end px-2">
        <CollapseGridChip visible={focusRange !== null} language={language} onCollapse={() => collapseRef.current()} />
      </div>
      <JumpToNowChip
        visible={!futureDay && nowOutOfView} direction={nowDirection} language={language}
        onJump={() => {
          if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
            nowSentinelRef.current?.scrollIntoView({ behavior: 'instant', block: 'center' });
          } else scrollToNow();
        }}
      />

      {/* A pill in the last minutes hangs below the last line: leave it room. */}
      <div className={`relative flex gap-2 px-2 pb-6 ${focusRange !== null ? 'pt-16' : 'pt-3'}`}>
        <TimeGridRuler
          yMap={yMap} gridHeightPx={gridHeightPx} language={language} focusRange={focusRange}
          ticksVisible={ticksVisible} activeTicks={activeTicks} nowTopPx={nowTopPx} clampedNow={clampedNow}
        />

        <div ref={gridColumnRef} className="relative min-w-0 flex-1 border-s border-hairline" style={{ height: `${gridHeightPx}px` }}>
          <TimeGridHourLines yMap={yMap} activeTicks={activeTicks} foldedRanges={foldedRanges} />

          {gapSlices.map((slice) => {
            if (slice.data.folded) return null; // Expired gaps take no grid space.
            const isCurrent = clampedNow >= slice.startMin && clampedNow < slice.endMin;
            return (
              <FreeGapSlot
                key={slice.key} gap={slice.data} topPx={slice.topPx} heightPx={slice.heightPx}
                language={language} systemCount={gapSystemCounts.get(slice.key) ?? 0} onSelectGap={toggleGap}
                nowMin={isCurrent ? clampedNow : undefined}
                // 20px = the system pill height; the label starts below the now line and any pill on it.
                labelOffsetPx={freeLabelOffset(isCurrent ? nowTopPx - slice.topPx + 8 : 0, pillTops.map((top) => top - slice.topPx), 20, slice.heightPx < STACKED_CONTENT_PX ? 20 : STACKED_CONTENT_PX)}
              />
            );
          })}
          {focusRange && (() => {
            const isFocusCurrent = !futureDay && clampedNow >= focusRange.startMin && clampedNow < focusRange.endMin;
            return (
              <FreeGapSlot
                key={`focus-${focusRange.startMin}-${focusRange.endMin}`}
                gap={focusRange} topPx={focusTopPx} heightPx={focusHeightPx} language={language}
                dataGapKey={FOCUS_DOM_KEY} expanded onSelectGap={selectFocusedGap}
                nowMin={isFocusCurrent ? clampedNow : undefined}
                labelOffsetPx={freeLabelOffset(isFocusCurrent ? nowTopPx - focusTopPx + 8 : 0, pillTops.map((top) => top - focusTopPx), 20, STACKED_CONTENT_PX)}
              />
            );
          })()}
          {systemCards.map(({ slice, slot, piece }) => (
            <TimeBlockCard key={slice.key} variant="background" slot={slot} piece={piece} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {lockedSlices.map((slice) => (
            <TimeBlockCard
              key={slice.key} variant="locked" block={slice.data} topPx={slice.topPx} heightPx={slice.heightPx}
              sliceStartMin={slice.startMin} sliceEndMin={slice.endMin} isContinuation={slice.key.endsWith('-p2')}
              language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} nowOffsetPx={nowTopPx - slice.topPx}
              isBlockedFlash={Boolean(flashInterval && slice.startMin < flashInterval.end && flashInterval.start < slice.endMin)}
            />
          ))}
          {activeSlices.map((slice) => hidden.has(slice.key) ? null : (
            <div key={slice.key} className="contents" data-timeline-item-id={slice.data.id} onFocusCapture={() => onFocusItem?.(slice.data.id)}>
              <TimeBlockCard
                variant="active" slot={columnSlots.get(slice.key)} piece={cardPieces.get(slice.key)} reserve={reserve.has(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language}
                isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin}
                nowOffsetPx={clampedNow >= slice.startMin && clampedNow < slice.endMin ? nowTopPx - slice.topPx : undefined}
                isDragging={Boolean(dragState?.hasMoved && dragState.item.id === slice.data.id)}
                shiftPx={shiftById && dragState?.item.id !== slice.data.id ? (shiftById.get(slice.data.id) ?? 0) : undefined}
                dockedSystems={dockedSystemsByKey.get(slice.key)} onSelect={futureDay && !onSelectActiveItem ? undefined : handleSelectActive}
                onMovePointerDown={futureDay && !onCommitDragOrResize ? undefined : stableStartMove} onResizePointerDown={futureDay && !onCommitDragOrResize ? undefined : stableStartResize}
                onPointerMove={stablePointerMove} onPointerEnd={stablePointerEnd}
              />
            </div>
          ))}

          <PuzzleMore groups={more} language={language} onSelect={futureDay && !onSelectActiveItem ? undefined : handleSelectActive} />
          <OverlapSeams slices={activeSlices} slots={columnSlots} yMap={yMap} draggingId={dragState?.hasMoved ? dragState.item.id : undefined} />
          <ReminderPins
            groups={reminderGroups} slices={activeSlices} yMap={yMap} language={language} draggingId={dragState?.hasMoved ? dragState.item.id : undefined}
            onSelect={futureDay && !onSelectActiveItem ? undefined : handleSelectActive} onMovePointerDown={futureDay && !onCommitDragOrResize ? undefined : stableStartMove}
            onPointerMove={stablePointerMove} onPointerEnd={stablePointerEnd}
          />
          {activePreviewDrag && (
            <TimeGridDragPreview dragState={activePreviewDrag} yMap={yMap} walls={wallsOf(activePreviewDrag.item)} language={language} />
          )}

          {!futureDay && (
            <>
              <div ref={nowSentinelRef} style={{ top: `${nowTopPx}px` }} aria-hidden="true" className="pointer-events-none absolute inset-x-0 h-px" />
              <TimeGridNowLine nowTopPx={nowTopPx} />
            </>
          )}
        </div>
      </div>

    </section>
  );
};
