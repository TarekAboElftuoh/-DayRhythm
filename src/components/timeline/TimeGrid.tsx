import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate, motion, type AnimationPlaybackControls } from 'framer-motion';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import {
  formatDurationAr,
  type DayTimelineLockedBlock,
  type DayTimelineModel,
  type DayTimelinePlacedItem,
} from '../../engines/lifeRhythmEngine';
import { FreeGapSlot } from './FreeGapSlot';
import { TimeBlockCard } from './TimeBlockCard';
import { TimeGridHeader } from './TimeGridHeader';
import { assignColumns, splitSystemSlices } from './timelineColumns';
import { isSystemBlockId } from '../../engines/rhythm/timelineTypes';
import { createDayYMapper, SLEEP_CAP_PX } from './dayYMapper';
import {
  formatHourRulerLabel,
  isBackgroundTimelineItem,
  type BackgroundGridItem,
} from './types';
import { PX_PER_HOUR, PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import { clampVisualSliceToLocked, getClampedDragPreviewRect, type VisualLockedBound } from './timelineCollision';

const MINUTES_PER_DAY = 24 * 60;
/** Time-scale multiplier while a block is being dragged in the grid. */
const DRAG_ZOOM = 3;
/** Gap tap zoom: the gap is scaled to fill this share of the viewport height. */
const GAP_FILL_RATIO = 0.7;
const GAP_ZOOM_MIN = 1.5;
const GAP_ZOOM_MAX = 24;
/** Where the zoomed gap's top edge lands in the viewport (share of its height). */
const GAP_TOP_RATIO = 0.15;
/** Visual free-slot minimum on the grid (5–14 min gaps render instead of leaving dark holes). */
const VISUAL_GAP_MIN_MIN = 5;
const isBackgroundLockedBlock = (blk: DayTimelineLockedBlock): boolean => isSystemBlockId(blk.id);
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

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
  // Tapping a free gap zooms the grid in place (page grows, so no scroll clamping). The gap is
  // the zoomed focus; exiting restores the scroll position saved on entry.
  const [gapFocus, setGapFocus] = useState<FreeWindow | null>(null);
  const savedScrollRef = useRef(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const showBackgroundEvents = controlledShowBg ?? internalShowBg;
  const toggleBg = onToggleBackgroundEvents ?? (() => setInternalShowBg((prev) => !prev));
  const [optimisticOverrides, setOptimisticOverrides] = useState<
    Record<string, { startMin: number; durationMin: number }>
  >({});

  // Latest commit per item id. An older commit that resolves late must not clear a newer override.
  const commitSeqRef = useRef<Record<string, number>>({});
  const handleCommitDrag = async (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number }) => {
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
  };

  const hardLockedBlocks = useMemo(() => model.lockedBlocks.filter((blk) => !isBackgroundLockedBlock(blk)), [model.lockedBlocks]);

  // Single scale source: zoom multiplies px/min and the sleep cap, so the mapper, slices,
  // locked bounds, now-line and drag math all rescale together.
  const [zoom, setZoom] = useState(1);
  // Tween the zoom number itself (not CSS top/height) so the scroll anchor and drag math stay in step.
  // Starting a new tween stops the old one, so a quick drop reverses from wherever the zoom is.
  const zoomValueRef = useRef(1);
  const zoomAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const animateZoom = (to: number, duration: number, onDone?: () => void) => {
    zoomAnimRef.current?.stop();
    zoomAnimRef.current = animate(zoomValueRef.current, to, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        zoomValueRef.current = v;
        setZoom(v);
      },
      onComplete: onDone,
    });
  };
  useEffect(() => () => zoomAnimRef.current?.stop(), []);
  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: handleCommitDrag,
      pxPerMin: PX_PER_MIN * zoom,
      // Inside a zoomed gap the zoom is already the working scale: drag must not reset it.
      tickStepMin: gapFocus ? 1 : undefined,
      onDragStart: () => {
        if (!gapFocus) animateZoom(DRAG_ZOOM, 0.18);
      },
      onDragEnd: () => {
        if (!gapFocus) animateZoom(1, 0.22);
      },
    });

  const yMap = useMemo(
    () => createDayYMapper(hardLockedBlocks, PX_PER_MIN * zoom, SLEEP_CAP_PX * zoom),
    [hardLockedBlocks, zoom]
  );

  // Remember the minute under the finger so zoom transitions can keep it on screen.
  const anchorMinRef = useRef<number | null>(null);
  if (dragState?.hasMoved) anchorMinRef.current = dragState.startMin;
  const prevZoomRef = useRef(1);
  useLayoutEffect(() => {
    const prev = prevZoomRef.current;
    prevZoomRef.current = zoom;
    const min = anchorMinRef.current;
    if (prev === zoom || min === null) return;
    const before = createDayYMapper(hardLockedBlocks, PX_PER_MIN * prev, SLEEP_CAP_PX * prev).minToY(min);
    const after = createDayYMapper(hardLockedBlocks, PX_PER_MIN * zoom, SLEEP_CAP_PX * zoom).minToY(min);
    const delta = after - before;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' as ScrollBehavior });
  }, [zoom, hardLockedBlocks]);
  const gridHeightPx = yMap.gridHeightPx;

  // Enter: keep the gap's top edge where it was tapped while zooming, then glide it to the
  // upper part of the viewport so the whole gap is visible with room to drag inside it.
  const enterGapZoom = (g: FreeWindow, gapScreenTop: number) => {
    if (gapFocus) return;
    savedScrollRef.current = window.scrollY;
    const vh = window.innerHeight;
    const gapPx = Math.max(1, g.durationMin) * PX_PER_MIN;
    const target = Math.min(GAP_ZOOM_MAX, Math.max(GAP_ZOOM_MIN, (vh * GAP_FILL_RATIO) / gapPx));
    setGapFocus(g);
    anchorMinRef.current = g.startMin;
    animateZoom(target, 0.35, () => {
      const scrollDelta = gapScreenTop - vh * GAP_TOP_RATIO;
      if (Math.abs(scrollDelta) > 1) window.scrollBy({ top: scrollDelta, behavior: 'smooth' });
    });
  };

  // Exit: zoom back to the day view, then restore the exact scroll position from entry.
  const exitGapZoom = () => {
    if (!gapFocus) return;
    anchorMinRef.current = gapFocus.startMin;
    setGapFocus(null);
    animateZoom(1, 0.3, () => window.scrollTo({ top: savedScrollRef.current, behavior: 'instant' as ScrollBehavior }));
  };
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
        return yMap.mapSlices([{ startMin, endMin, key: item.id, data: eff }])
          .map((sl) => ({ ...sl, ...clampVisualSliceToLocked(sl.startMin, sl.endMin, sl.topPx, sl.heightPx, lockedBounds, gridHeightPx) }));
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
  // Per-5-minute marks across the zoomed gap (ruler labels every 15 min), so placement is precise.
  const gapTicks = gapFocus
    ? Array.from({ length: Math.floor((gapFocus.endMin - gapFocus.startMin) / 5) + 1 }, (_, i) => gapFocus.startMin + i * 5)
    : [];
  // Visual gaps = exact complement of what this grid actually renders as blocking cards
  // (hard-locked prayers/sleep + active user items). System/background items are excluded so they
  // never cut a gap. Independent of computeFreeWindows, so no busy-buffer or min-gap voids.
  const visualGaps = useMemo<FreeWindow[]>(() => {
    const rendered = [...lockedSlices, ...activeSlices]
      .map((s) => [s.startMin, s.endMin] as const)
      .sort((a, b) => a[0] - b[0]);
    const gaps: FreeWindow[] = [];
    const pushGap = (startMin: number, endMin: number) => {
      const durationMin = endMin - startMin;
      if (durationMin >= VISUAL_GAP_MIN_MIN) {
        gaps.push({ startMin, endMin, durationMin, label: '' });
      }
    };
    let cursor = 0;
    for (const [s, e] of rendered) {
      if (s > cursor) pushGap(cursor, s);
      cursor = Math.max(cursor, e);
    }
    if (cursor < MINUTES_PER_DAY) pushGap(cursor, MINUTES_PER_DAY);
    return gaps;
  }, [lockedSlices, activeSlices]);

  // Same mapper as every card, so each gap's top/bottom lands exactly on its neighbours' edges.
  const gapSlices = useMemo(
    () => yMap.mapSlices(visualGaps.map((gap) => ({ startMin: gap.startMin, endMin: gap.endMin, key: `gap-${gap.startMin}-${gap.endMin}`, data: gap }))),
    [visualGaps, yMap]
  );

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

      <div className="relative flex bg-[#000000] px-2 py-3">
        <div className="relative w-12 shrink-0 select-none" style={{ height: `${gridHeightPx}px` }}>
          {HOURS.map((hour) => {
            const top = yMap.minToY(hour * 60);
            const h = yMap.minToY((hour + 1) * 60) - top;
            const showLabel = h >= 18 || !yMap.isHourInSleep(hour);
            return (
              <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="absolute inset-x-0 flex items-start justify-end pl-2">
                {showLabel && (
                  <span className="-translate-y-2 font-mono-tabular text-[10px] font-medium text-zinc-500">
                    {formatHourRulerLabel(hour, language)}
                  </span>
                )}
              </div>
            );
          })}
          {gapTicks.filter((m) => m % 15 === 0).map((m) => (
            <div key={`gl-${m}`} style={{ top: `${yMap.minToY(m)}px` }} className="absolute inset-x-0 flex items-start justify-end pl-2">
              <span className="-translate-y-2 font-mono-tabular text-[9px] text-[#7FFFD4]/70">
                {formatMinutes12h(m, language)}
              </span>
            </div>
          ))}
        </div>

        <div className="relative flex-1 border-r border-white/10" style={{ height: `${gridHeightPx}px` }}>
          {HOURS.map((hour) => {
            const top = yMap.minToY(hour * 60);
            const h = yMap.minToY((hour + 1) * 60) - top;
            return (
              <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="pointer-events-none absolute inset-x-0 border-t border-white/[0.06]">
                {h >= 36 && (
                  <div style={{ top: `${yMap.minToY(hour * 60 + 30) - top}px` }} className="absolute inset-x-0 border-t border-dashed border-white/[0.025]" />
                )}
              </div>
            );
          })}
          {gapTicks.map((m) => (
            <div
              key={`gm-${m}`}
              style={{ top: `${yMap.minToY(m)}px` }}
              className={`pointer-events-none absolute inset-x-0 border-t ${m % 15 === 0 ? 'border-[#7FFFD4]/20' : 'border-white/[0.04]'}`}
            />
          ))}

          {gapSlices.map((slice) => (
            <FreeGapSlot
              key={slice.key}
              gap={slice.data}
              topPx={slice.topPx}
              heightPx={slice.heightPx}
              language={language}
              onSelectGap={(g, topScreenY) => {
                enterGapZoom(g, topScreenY);
                onSelectFreeGap?.(g);
              }}
            />
          ))}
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
              dockedSystems={(systemSplit.docked.get(slice.key) ?? []).map((d) => ({
                key: d.slice.key,
                item: d.slice.data,
                relTopPx: d.relTopPx,
                isNow: clampedNow >= d.slice.startMin && clampedNow < d.slice.endMin,
              }))}
              onSelect={(item) => { if (consumeClickAllowed()) onSelectActiveItem?.(item); }}
              onMovePointerDown={startMove} onResizePointerDown={startResize}
              onPointerMove={handlePointerMove} onPointerEnd={handlePointerEnd}
            />
          ))}

          {dragState?.hasMoved && (() => {
            const topPx = yMap.minToY(dragState.startMin);
            // Exact preview height: a 5-min drag previews 5 min, with no 26px floor spilling into neighbours.
            const rawH = yMap.minToY(dragState.startMin + dragState.durationMin) - topPx;
            const r = getClampedDragPreviewRect(dragState.startMin, dragState.durationMin, 0, PX_PER_MIN * zoom, lockedBounds, gridHeightPx);
            const previewTop = topPx;
            const previewH = Math.min(r.heightPx, rawH);
            return (
              <div
                style={{ top: `${previewTop}px`, height: `${previewH}px`, maxHeight: `${previewH}px` }}
                className="pointer-events-none absolute inset-x-1 z-50 rounded-xl border-2 border-[#7FFFD4] bg-[#7FFFD4]/15 shadow-[0_0_24px_rgba(127,255,212,0.35)]"
              >
                <div
                  className={`absolute right-2 ${
                    dragState.startMin < 45 ? 'top-full mt-1.5' : '-top-8'
                  } inline-flex items-center gap-1.5 rounded-full border border-[#7FFFD4]/60 bg-[#040B09]/95 px-2.5 py-1 font-mono-tabular text-[11px] font-bold text-[#7FFFD4] shadow-lg whitespace-nowrap`}
                >
                  <span>
                    {formatMinutes12h(dragState.startMin, language)} –{' '}
                    {formatMinutes12h(dragState.startMin + dragState.durationMin, language)}
                  </span>
                  <span className="text-zinc-400">·</span>
                  <span className="text-white">{formatDurationAr(dragState.durationMin)}</span>
                  {dragState.skippedLocked && (
                    <span className="text-[10px] text-amber-300">⚡ تخطي مقفل</span>
                  )}
                </div>
              </div>
            );
          })()}

          <div
            style={{ top: `${nowTopPx}px` }}
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 z-40 flex items-center"
          >
            <span className="h-2.5 w-2.5 -mr-[5px] rounded-full bg-[#7FFFD4] shadow-[0_0_10px_#7FFFD4]" />
            <div className="h-[1.5px] flex-1 bg-[#7FFFD4]/80 shadow-[0_0_8px_rgba(127,255,212,0.6)]" />
            <span className="mr-1.5 rounded-full bg-[#7FFFD4] px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold text-black">
              {formatMinutes12h(clampedNow, language)}
            </span>
          </div>
        </div>
      </div>
      {gapFocus &&
        createPortal(
          <motion.button
            type="button"
            aria-label={language === 'ar' ? 'إغلاق التكبير' : 'Exit zoom'}
            onClick={exitGapZoom}
            initial={{ opacity: 0, x: '-50%', y: 12 }}
            animate={{ opacity: 1, x: '-50%', y: 0 }}
            className="fixed bottom-6 left-1/2 z-[70] flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#7FFFD4]/50 bg-[#040B09]/95 text-[#7FFFD4] shadow-[0_0_18px_rgba(127,255,212,0.3)]"
          >
            <X className="h-4 w-4" />
          </motion.button>,
          document.body
        )}
    </section>
  );
};
