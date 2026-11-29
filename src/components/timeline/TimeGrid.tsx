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
import { createDayYMapper, SLEEP_CAP_PX, type PxSpan } from './dayYMapper';
import {
  formatHourRulerLabel,
  isBackgroundTimelineItem,
  type BackgroundGridItem,
} from './types';
import { PX_PER_MIN, useTimelineDrag } from './useTimelineDrag';
import { cancelSnoozeTimersForTarget } from '../../app/alertSnoozeTimers';
import {
  clampVisualSliceToLocked,
  getClampedDragPreviewRect,
  normalizeLockedIntervals,
  type LockedInterval,
  type VisualLockedBound,
} from './timelineCollision';

const MINUTES_PER_DAY = 24 * 60;
/** Time-scale multiplier while a block is being dragged in the grid. */
const DRAG_ZOOM = 3;
/** Idle gaps collapse to this many px by default (like the sleep cap); never taller than their natural height. */
const GAP_COLLAPSED_PX = 24;
/** An expanded gap fills this share of the viewport height, whatever its duration. */
const GAP_EXPAND_RATIO = 0.6;
/** Where an expanded gap's top edge lands in the viewport (share of its height). */
const GAP_TOP_RATIO = 0.15;
/** Standalone short blocks (5–17 min) are held to this many px so the pill stays readable. */
const PILL_MIN_PX = 18;
/** Visual free-slot minimum on the grid (5–14 min gaps render instead of leaving dark holes). */
const VISUAL_GAP_MIN_MIN = 5;
/** Ruler labels need at least this much height to avoid stacking. */
const LABEL_MIN_PX = 14;
/** Hour borders thinner than this would stack into a striped band, so they are skipped. */
const HOUR_LINE_MIN_PX = 6;
const isBackgroundLockedBlock = (blk: DayTimelineLockedBlock): boolean => isSystemBlockId(blk.id);
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
/** DOM key of the expanded range's slot, so the grid can scroll to it once the tween lands. */
const FOCUS_DOM_KEY = 'focus';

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

/** Everything that decides the grid's shape, computed in minutes (never from pixels). */
interface GridStructure {
  gaps: FreeWindow[];
  /** Standalone active items too short for their own height: they get a PILL_MIN_PX floor. */
  pills: LockedInterval[];
}

function buildGridStructure(
  hardLocked: DayTimelineLockedBlock[],
  placed: DayTimelinePlacedItem[],
  overrides: Record<string, { startMin: number; durationMin: number }>
): GridStructure {
  const blockers = normalizeLockedIntervals(hardLocked);
  const active = placed
    .filter((p) => !isBackgroundTimelineItem(p))
    .map((item) => {
      const ov = overrides[item.id];
      const startMin = ov ? ov.startMin : item.startMin;
      const durationMin = ov ? ov.durationMin : item.durationMin;
      const s = ((startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
      const e = Math.min(MINUTES_PER_DAY, s + Math.max(1, durationMin));
      return { start: s, end: e };
    });

  const occupied = [...blockers, ...active].sort((a, b) => a.start - b.start);
  const gaps: FreeWindow[] = [];
  const pushGap = (startMin: number, endMin: number) => {
    const durationMin = endMin - startMin;
    if (durationMin >= VISUAL_GAP_MIN_MIN) gaps.push({ startMin, endMin, durationMin, label: '' });
  };
  let cursor = 0;
  for (const iv of occupied) {
    if (iv.start > cursor) pushGap(cursor, iv.start);
    cursor = Math.max(cursor, iv.end);
  }
  if (cursor < MINUTES_PER_DAY) pushGap(cursor, MINUTES_PER_DAY);

  // A short item is only floored when nothing else touches its range, so the floor never overlaps a neighbour.
  const pills = active.filter(
    (r) =>
      (r.end - r.start) * PX_PER_MIN < PILL_MIN_PX &&
      occupied.filter((o) => o.end > r.start && o.start < r.end).length === 1
  );
  return { gaps, pills };
}

const overlapsRange = (range: FreeWindow | null, start: number, end: number): boolean =>
  range !== null && start < range.endMin && end > range.startMin;

/**
 * Pixel spans for the mapper. The expanded range (tweened by t) takes one span over its whole length,
 * and every gap or pill that touches that range is dropped, so a block dropped inside keeps the
 * expanded scale instead of splitting the focus.
 */
function buildSpans(structure: GridStructure, range: FreeWindow | null, t: number, zoom: number, vh: number): PxSpan[] {
  const wakePx = PX_PER_MIN * zoom;
  const spans: PxSpan[] = [];
  if (range) {
    const collapsed = Math.min(wakePx, (GAP_COLLAPSED_PX * zoom) / range.durationMin);
    const expanded = (GAP_EXPAND_RATIO * vh) / range.durationMin;
    spans.push({ start: range.startMin, end: range.endMin, pxPerMin: collapsed + (expanded - collapsed) * t });
  }
  for (const g of structure.gaps) {
    if (overlapsRange(range, g.startMin, g.endMin)) continue;
    spans.push({ start: g.startMin, end: g.endMin, pxPerMin: Math.min(wakePx, (GAP_COLLAPSED_PX * zoom) / g.durationMin) });
  }
  for (const p of structure.pills) {
    if (overlapsRange(range, p.start, p.end)) continue;
    spans.push({ start: p.start, end: p.end, pxPerMin: PILL_MIN_PX / (p.end - p.start) });
  }
  return spans;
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

  // Expanded range: focusRange is the minute span of the tapped gap. It stays fixed when blocks are
  // dropped inside it, so focus survives those edits. expandT tweens it from compressed (0) to expanded (1).
  const [focusRange, setFocusRange] = useState<FreeWindow | null>(null);
  const [expandT, setExpandT] = useState(0);
  const expandTRef = useRef(0);
  const expandAnimRef = useRef<AnimationPlaybackControls | null>(null);
  const animateExpand = (to: number, duration: number, onDone?: () => void) => {
    expandAnimRef.current?.stop();
    expandAnimRef.current = animate(expandTRef.current, to, {
      duration,
      ease: 'easeOut',
      onUpdate: (v) => {
        expandTRef.current = v;
        setExpandT(v);
      },
      onComplete: onDone,
    });
  };
  useEffect(
    () => () => {
      zoomAnimRef.current?.stop();
      expandAnimRef.current?.stop();
    },
    []
  );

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
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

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

  const { dragState, startMove, startResize, handlePointerMove, handlePointerEnd, consumeClickAllowed } =
    useTimelineDrag({
      lockedBlocks: hardLockedBlocks,
      onCommitDrag: handleCommitDrag,
      pxPerMin: PX_PER_MIN * zoom,
      // Drag uses the grid's own mapper, so pointer Y stays in step across compressed gaps and sleep.
      yScale: { minToY: (m: number) => yMap.minToY(m), yToMin: (y: number) => yMap.yToMin(y) },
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

  // Expanded range is tweened in place: its top edge stays put, so a scroll to its top is all that's needed.
  const scrollToFocus = () => {
    const el = rootRef.current?.querySelector<HTMLElement>(`[data-gap-key="${FOCUS_DOM_KEY}"]`);
    if (!el) return;
    const delta = el.getBoundingClientRect().top - window.innerHeight * GAP_TOP_RATIO;
    if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'smooth' });
  };

  const collapseGap = () => {
    if (!focusRange) return;
    animateExpand(0, 0.3, () => setFocusRange(null));
  };
  // The outside-tap listener reads this ref, so it never needs to re-register when the callback changes.
  const collapseRef = useRef(collapseGap);
  collapseRef.current = collapseGap;

  const toggleGap = (g: FreeWindow) => {
    // A tap inside the expanded range does nothing: only the close pill, Escape, or an outside tap collapse it.
    if (overlapsRange(focusRange, g.startMin, g.endMin)) return;
    expandAnimRef.current?.stop();
    expandTRef.current = 0;
    setExpandT(0);
    setFocusRange(g);
    animateExpand(1, focusRange ? 0.3 : 0.35, scrollToFocus);
    onSelectFreeGap?.(g);
  };

  const hasFocus = focusRange !== null;
  // Collapse on Escape or on a tap outside the grid. Taps on grid cards are inside, so dragging into the gap keeps it open.
  useEffect(() => {
    if (!hasFocus) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) collapseRef.current();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') collapseRef.current();
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [hasFocus]);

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

  // Adaptive ruler inside the expanded range: ≥4h hourly + :30 minors, 1.5–4h hourly + 15/30 minors,
  // shorter gaps every 5 min with 15-min labels. Aligned to the clock, not to the range's start.
  const ticksVisible = focusRange !== null && expandT >= 0.6;
  const focusTicks = useMemo(() => {
    if (!focusRange) return [] as Array<{ min: number; major: boolean; labeled: boolean }>;
    const dur = focusRange.durationMin;
    const step = dur >= 240 ? 30 : dur >= 90 ? 15 : 5;
    const ticks: Array<{ min: number; major: boolean; labeled: boolean }> = [];
    for (let m = Math.ceil(focusRange.startMin / step) * step; m < focusRange.endMin; m += step) {
      const major = m % 60 === 0;
      ticks.push({ min: m, major, labeled: dur >= 90 ? major : m % 15 === 0 });
    }
    return ticks;
  }, [focusRange]);
  const activeTicks = ticksVisible ? focusTicks : [];

  // Gaps inside the expanded range are replaced by the range's own slot, so they are not drawn twice.
  // Same mapper as every card, so each gap's top/bottom lands exactly on its neighbours' edges.
  const gapSlices = useMemo(
    () =>
      yMap.mapSlices(
        structure.gaps
          .filter((gap) => !overlapsRange(focusRange, gap.startMin, gap.endMin))
          .map((gap) => ({ startMin: gap.startMin, endMin: gap.endMin, key: `gap-${gap.startMin}-${gap.endMin}`, data: gap }))
      ),
    [structure, focusRange, yMap]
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
            // Inside the expanded range the labelled ticks below take over, so hour labels are not doubled.
            const inFocus = ticksVisible && focusRange !== null && hour * 60 >= focusRange.startMin && hour * 60 < focusRange.endMin;
            const showLabel = h >= LABEL_MIN_PX && !inFocus;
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
          {activeTicks.filter((t) => t.labeled).map((t) => (
            <div key={`gl-${t.min}`} style={{ top: `${yMap.minToY(t.min)}px` }} className="absolute inset-x-0 flex items-start justify-end pl-2">
              <span className="-translate-y-2 font-mono-tabular text-[9px] text-[#7FFFD4]/70">
                {formatMinutes12h(t.min, language)}
              </span>
            </div>
          ))}
        </div>

        <div className="relative flex-1 border-r border-white/10" style={{ height: `${gridHeightPx}px` }}>
          {HOURS.map((hour) => {
            const top = yMap.minToY(hour * 60);
            const h = yMap.minToY((hour + 1) * 60) - top;
            if (h < HOUR_LINE_MIN_PX) return null;
            return (
              <div key={hour} style={{ top: `${top}px`, height: `${h}px` }} className="pointer-events-none absolute inset-x-0 border-t border-white/[0.06]">
                {h >= 36 && (
                  <div style={{ top: `${yMap.minToY(hour * 60 + 30) - top}px` }} className="absolute inset-x-0 border-t border-dashed border-white/[0.025]" />
                )}
              </div>
            );
          })}
          {activeTicks.map((t) => (
            <div
              key={`gm-${t.min}`}
              style={{ top: `${yMap.minToY(t.min)}px` }}
              className={`pointer-events-none absolute inset-x-0 border-t ${
                t.major ? 'border-[#7FFFD4]/30' : t.labeled ? 'border-[#7FFFD4]/20' : 'border-white/[0.04]'
              }`}
            />
          ))}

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
            // The expanded range: no-op on tap (see toggleGap), so only the close pill or Escape collapses it.
            <FreeGapSlot
              gap={focusRange}
              topPx={yMap.minToY(focusRange.startMin)}
              heightPx={yMap.minToY(focusRange.endMin) - yMap.minToY(focusRange.startMin)}
              language={language}
              dataGapKey={FOCUS_DOM_KEY}
              expanded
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
            // Exact preview height: a 5-min drag previews 5 min, with no floor spilling into neighbours.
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
      {focusRange &&
        createPortal(
          <motion.button
            type="button"
            aria-label={language === 'ar' ? 'طيّ الفجوة' : 'Collapse gap'}
            onClick={() => collapseRef.current()}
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
