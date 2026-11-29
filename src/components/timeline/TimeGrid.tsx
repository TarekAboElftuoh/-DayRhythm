import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { animate, type AnimationPlaybackControls } from 'framer-motion';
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
import { assignColumns } from './timelineColumns';
import { createDayYMapper, SLEEP_CAP_PX } from './dayYMapper';
import {
  formatHourRulerLabel,
  isBackgroundLockedBlock,
  isBackgroundTimelineItem,
  type BackgroundGridItem,
} from './types';
import { PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';

const MINUTES_PER_DAY = 24 * 60;
/** Time-scale multiplier while a block is being dragged in the grid. */
const DRAG_ZOOM = 3;
/** Free slots shorter than this are not drawn (sub-5-minute slivers are not tap targets). */
const MIN_GAP_SLOT_MIN = 5;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

type Span = { startMin: number; endMin: number };

/** Sort and merge overlapping or touching spans. */
function mergeSpans(spans: Span[]): Span[] {
  const sorted = spans.filter((s) => s.endMin > s.startMin).sort((a, b) => a.startMin - b.startMin);
  const out: Span[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && s.startMin <= last.endMin) last.endMin = Math.max(last.endMin, s.endMin);
    else out.push({ startMin: s.startMin, endMin: s.endMin });
  }
  return out;
}

/** Splits a [startMin, endMin) span that may wrap past midnight into 0..1440 spans. */
function toDaySpans(startMin: number, endMin: number): Span[] {
  const len = endMin - startMin;
  if (len <= 0) return [];
  const s = ((startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const e = s + len;
  if (e <= MINUTES_PER_DAY) return [{ startMin: s, endMin: e }];
  return [
    { startMin: s, endMin: MINUTES_PER_DAY },
    { startMin: 0, endMin: Math.min(MINUTES_PER_DAY, e - MINUTES_PER_DAY) },
  ];
}

/** Parts of `span` not covered by `busy` (busy must be merged and sorted). */
function subtractSpans(span: Span, busy: Span[]): Span[] {
  const parts: Span[] = [];
  let cursor = span.startMin;
  for (const b of busy) {
    if (cursor >= span.endMin) break;
    if (b.endMin <= cursor) continue;
    if (b.startMin >= span.endMin) break;
    if (b.startMin > cursor) parts.push({ startMin: cursor, endMin: b.startMin });
    cursor = Math.max(cursor, b.endMin);
  }
  if (cursor < span.endMin) parts.push({ startMin: cursor, endMin: span.endMin });
  return parts;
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

  // THE geometry source: every top/height in this grid (axis, gridlines, now-line, anchors,
  // events, free slots, drag preview) comes from this one mapper.
  const yMap = useMemo(
    () => createDayYMapper(hardLockedBlocks, PX_PER_MIN * zoom, SLEEP_CAP_PX * zoom),
    [hardLockedBlocks, zoom]
  );
  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: handleCommitDrag,
      pxPerMin: PX_PER_MIN * zoom,
      yScale: yMap,
      onDragStart: () => animateZoom(DRAG_ZOOM, 0.18),
      onDragEnd: () => animateZoom(1, 0.22),
    });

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
  // Active items are drawn at their exact [startMin, endMin]. Real minute overlaps are resolved by lanes, not by clipping.
  const activeSlices = useMemo(
    () =>
      model.placedBlocks.filter((item) => !isBackgroundTimelineItem(item)).flatMap((item) => {
        const ov = optimisticOverrides[item.id];
        const startMin = ov ? ov.startMin : item.startMin;
        const durationMin = ov ? ov.durationMin : item.durationMin;
        const endMin = startMin + durationMin;
        const eff = ov ? { ...item, startMin, endMin, durationMin } : item;
        return yMap.mapSlices([{ startMin, endMin, key: item.id, data: eff }]);
      }),
    [model.placedBlocks, optimisticOverrides, yMap]
  );
  // One lane pass over every card (locked anchors, system items, user blocks) so no two cards
  // render on top of each other. Positions stay on the true time scale; only horizontal placement changes.
  const columnSlots = useMemo(
    () => assignColumns([...lockedSlices, ...bgSlices, ...activeSlices].map((s) => ({ key: s.key, topPx: s.topPx, heightPx: s.heightPx }))),
    [lockedSlices, bgSlices, activeSlices]
  );
  // Free slots = the complement of everything actually drawn, over the whole day. The engine's
  // free windows are not the source (they drop prayer buffers, suhoor, short gaps...), which is
  // what left unexplained black voids. Engine windows are only used for label metadata.
  const visibleGapWindows = useMemo<FreeWindow[]>(() => {
    const rendered = mergeSpans([
      ...hardLockedBlocks.flatMap((b) => toDaySpans(b.startMin, b.endMin)),
      ...(showBackgroundEvents ? bgItems.flatMap((b) => toDaySpans(b.startMin, b.endMin)) : []),
      ...model.placedBlocks
        .filter((p) => !isBackgroundTimelineItem(p))
        .flatMap((p) => {
          const ov = optimisticOverrides[p.id];
          const startMin = ov ? ov.startMin : p.startMin;
          return toDaySpans(startMin, startMin + (ov ? ov.durationMin : p.durationMin));
        }),
    ]);
    const out: FreeWindow[] = [];
    for (const part of subtractSpans({ startMin: 0, endMin: MINUTES_PER_DAY }, rendered)) {
      if (part.endMin - part.startMin < MIN_GAP_SLOT_MIN) continue;
      const base = model.freeWindows.find((w) => w.startMin < part.endMin && w.endMin > part.startMin);
      out.push({ ...(base ?? {}), startMin: part.startMin, endMin: part.endMin, durationMin: part.endMin - part.startMin } as FreeWindow);
    }
    return out;
  }, [model.freeWindows, model.placedBlocks, hardLockedBlocks, bgItems, showBackgroundEvents, optimisticOverrides]);
  const gapSlices = useMemo(
    () =>
      yMap.mapSlices(
        visibleGapWindows.map((gap, idx) => ({ startMin: gap.startMin, endMin: gap.endMin, key: `gap-${gap.startMin}-${gap.endMin}-${idx}`, data: gap }))
      ),
    [visibleGapWindows, yMap]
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
          {gapSlices.map((slice) => (
            <FreeGapSlot
              key={slice.key}
              gap={slice.data}
              topPx={slice.topPx}
              heightPx={slice.heightPx}
              language={language}
              onSelectGap={(g) => onSelectFreeGap?.(g)}
            />
          ))}
          {bgSlices.map((slice) => (
            <TimeBlockCard key={slice.key} variant="background" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {lockedSlices.map((slice) => (
            <TimeBlockCard key={slice.key} variant="locked" block={slice.data} slot={columnSlots.get(slice.key)} topPx={slice.topPx} heightPx={slice.heightPx} language={language} isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin} />
          ))}
          {activeSlices.map((slice) => (
            <TimeBlockCard
              key={slice.key} variant="active" slot={columnSlots.get(slice.key)} item={slice.data} topPx={slice.topPx} heightPx={slice.heightPx} language={language}
              isNow={clampedNow >= slice.startMin && clampedNow < slice.endMin}
              isDragging={Boolean(dragState?.hasMoved && dragState.item.id === slice.data.id)}
              onSelect={(item) => { if (consumeClickAllowed()) onSelectActiveItem?.(item); }}
              onMovePointerDown={startMove} onResizePointerDown={startResize}
              onPointerMove={handlePointerMove} onPointerEnd={handlePointerEnd}
            />
          ))}

          {dragState?.hasMoved && (() => {
            const topPx = yMap.minToY(dragState.startMin);
            // Same mapper as the cards: height is minToY(end) - minToY(start), never a min-height floor.
            const previewH = Math.max(0, yMap.minToY(dragState.startMin + dragState.durationMin) - topPx);
            return (
              <div
                style={{ top: `${topPx}px`, height: `${previewH}px`, maxHeight: `${previewH}px` }}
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
    </section>
  );
};
