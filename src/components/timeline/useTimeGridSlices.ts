import { useMemo } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelineModel } from '../../engines/lifeRhythmEngine';
import { isSystemBlockId } from '../../engines/rhythm/timelineTypes';
import type { DockedSystemView } from './TimeBlockCard';
import { buildFocusTicks, type FocusTick } from './TimeGridLayers';
import { assignColumns, MIN_LANE_HEIGHT_PX, splitSystemSlices } from './timelineColumns';
import { markAbutting, touchingSliceKeys } from './timelineAbut';
import type { DayYMapper } from './dayYMapper';
import { isBackgroundTimelineItem, type BackgroundGridItem } from './types';
import { clampVisualSliceToLocked, type VisualLockedBound } from './timelineCollision';
import { isDawnAnchorTitle, MINUTES_PER_DAY, overlapsRange, type GridStructure } from './timeGridLayout';
import { groupReminderPins, isReminderItem } from '../../engines/rhythm/reminderPins';
import { POINT_TASK_SPAN_MIN } from '../../engines/rhythm/dayTaskPlacement';

const EMPTY_TICKS: FocusTick[] = [];
const SYSTEM_ROW_PX = 22;
const SYSTEM_PILL_PX = 20;
export const isBackgroundLockedBlock = (blk: DayTimelineLockedBlock): boolean => isSystemBlockId(blk.id);

export interface SliceRect {
  startMin: number;
  endMin: number;
  topPx: number;
  heightPx: number;
  key: string;
}

/**
 * Collapses system micro-items inside tight gaps into a per-gap badge, while keeping
 * sunlight sessions visible in unfolded gaps regardless of mobile/desktop compact zoom.
 */
export function collapseGapSystemSlices<
  B extends SliceRect & { data: { id: string; title: string } },
  G extends SliceRect & { data: { folded?: boolean } },
  A extends Pick<SliceRect, 'startMin' | 'endMin'>,
>(
  bgSlices: readonly B[],
  gapSlices: readonly G[],
  activeSlices: readonly A[]
): { visibleBgSlices: B[]; gapSystemCounts: Map<string, number> } {
  const counts = new Map<string, number>();
  const collapsed = new Set<string>();
  const clampedTops = new Map<string, number>();
  for (const g of gapSlices) {
    const inGap = bgSlices.filter(
      (b) =>
        b.startMin >= g.startMin &&
        b.startMin < g.endMin &&
        !isDawnAnchorTitle(b.data.title) &&
        !activeSlices.some((a) => a.startMin < b.endMin && b.startMin < a.endMin)
    );
    const maxTop = Math.max(g.topPx, g.topPx + g.heightPx - SYSTEM_PILL_PX);
    const collapsible = g.data.folded ? inGap : inGap.filter((b) => !b.data.id.startsWith('sunlight_'));
    if (collapsible.length >= 1 && inGap.length * SYSTEM_ROW_PX + SYSTEM_PILL_PX > g.heightPx) {
      counts.set(g.key, collapsible.length);
      for (const b of collapsible) collapsed.add(b.key);
      for (const b of inGap) {
        if (!collapsed.has(b.key) && b.topPx > maxTop) clampedTops.set(b.key, maxTop);
      }
    } else if (inGap.length === 1 && inGap[0].topPx > maxTop) {
      clampedTops.set(inGap[0].key, maxTop);
    }
  }
  const visible = bgSlices
    .filter((b) => !collapsed.has(b.key))
    .map((b) => (clampedTops.has(b.key) ? { ...b, topPx: clampedTops.get(b.key)! } : b));
  return { visibleBgSlices: visible, gapSystemCounts: counts };
}

export function useTimeGridSlices({
  model,
  hardLockedBlocks,
  structure,
  yMap,
  nowMinutes,
  showBackgroundEvents,
  optimisticOverrides,
  focusRange,
  ticksVisible,
}: {
  model: DayTimelineModel;
  hardLockedBlocks: DayTimelineLockedBlock[];
  structure: GridStructure;
  yMap: DayYMapper;
  /** null = not today: nothing is "now". */
  nowMinutes: number | null;
  showBackgroundEvents: boolean;
  optimisticOverrides: Record<string, { startMin: number; durationMin: number }>;
  focusRange: FreeWindow | null;
  ticksVisible: boolean;
}) {
  const gridHeightPx = yMap.gridHeightPx;
  // -1 / far off-grid: no slice matches "now" and no ruler label is hidden for it.
  const clampedNow = nowMinutes === null ? -1 : ((Math.round(nowMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const nowTopPx = nowMinutes === null ? -1000 : yMap.minToY(clampedNow);

  const bgItems = useMemo<BackgroundGridItem[]>(() => [
    ...model.lockedBlocks.filter(isBackgroundLockedBlock).map((b) => ({
      id: b.id, title: b.titleAr, emoji: b.emoji, startMin: b.startMin, endMin: b.endMin, durationMin: b.durationMin, subtitleAr: b.subtitleAr, med: b.med,
    })),
    ...model.placedBlocks.filter(isBackgroundTimelineItem).map((p) => ({
      id: p.id, title: p.title, emoji: p.emoji, startMin: p.startMin, endMin: p.endMin, durationMin: p.durationMin, subtitleAr: p.subtitleAr,
    })),
  ], [model.lockedBlocks, model.placedBlocks]);

  const bgSlices = useMemo(
    // Suhoor / wake anchors stay visible even while system items are hidden.
    () => yMap.mapSlices(bgItems.filter((b) => showBackgroundEvents || (!isSystemBlockId(b.id) && isDawnAnchorTitle(b.title))).map((b) => ({ startMin: b.startMin, endMin: b.endMin, key: `bg-${b.id}`, data: b }))),
    [showBackgroundEvents, bgItems, yMap]
  );

  // Anchors take their height from the display range; startMin/endMin stay real for the card text.
  const lockedSlices = useMemo(
    () =>
      yMap.mapSlices(hardLockedBlocks.map((blk) => ({ startMin: blk.startMin, endMin: blk.endMin, key: blk.id, data: blk })))
        .map((sl) => {
          const anchor = structure.anchors.find((a) => a.id === sl.data.id);
          return anchor ? { ...sl, heightPx: Math.max(0, yMap.minToY(anchor.end) - sl.topPx) } : sl;
        }),
    [hardLockedBlocks, structure, yMap]
  );

  const lockedBounds = useMemo<VisualLockedBound[]>(
    () => lockedSlices.map((s) => ({ startMin: s.startMin, endMin: s.endMin, topPx: s.topPx, bottomPx: s.topPx + s.heightPx })),
    [lockedSlices]
  );

  const activeSlices = useMemo(
    () =>
      model.placedBlocks.filter((item) => !isBackgroundTimelineItem(item) && !isReminderItem(item)).flatMap((item) => {
        const ov = optimisticOverrides[item.id];
        const startMin = ov ? ov.startMin : item.startMin;
        const durationMin = ov ? ov.durationMin : item.durationMin;
        const endMin = startMin + durationMin;
        const eff = ov ? { ...item, startMin, endMin, durationMin } : item;
        const visualEnd = item.dayTaskId && durationMin === 0
          ? startMin + POINT_TASK_SPAN_MIN
          : (structure.displayEnds[item.id] ?? endMin);
        return yMap.mapSlices([{ startMin, endMin: visualEnd, key: item.id, data: eff }])
          .map((sl) => ({ ...sl, ...clampVisualSliceToLocked(sl.startMin, sl.endMin, sl.topPx, sl.heightPx, lockedBounds, gridHeightPx) }));
      }),
    [model.placedBlocks, optimisticOverrides, structure, lockedBounds, gridHeightPx, yMap]
  );

  const sizedActiveSlices = useMemo(() => {
    const touching = touchingSliceKeys(activeSlices);
    return activeSlices.map((sl) => {
      if (touching.has(sl.key) || sl.heightPx >= MIN_LANE_HEIGHT_PX) return sl;
      return { ...sl, ...clampVisualSliceToLocked(sl.startMin, sl.endMin, sl.topPx, MIN_LANE_HEIGHT_PX, lockedBounds, gridHeightPx) };
    });
  }, [activeSlices, lockedBounds, gridHeightPx]);

  // Reminders are pins, not cards: no column, no time taken.
  const reminderGroups = useMemo(
    () => groupReminderPins(model.placedBlocks.map((item) => {
      const ov = optimisticOverrides[item.id];
      return ov ? { ...item, startMin: ov.startMin, endMin: ov.startMin } : item;
    })),
    [model.placedBlocks, optimisticOverrides]
  );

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

  // Collapse colliding system micro-items inside compressed gaps into one summary badge on the gap;
  // tapping the gap expands it and reveals the individual cards.
  // Sunlight sessions stay visible in unfolded gaps regardless of mobile/desktop zoom.
  const { visibleBgSlices, gapSystemCounts } = useMemo(
    () => collapseGapSystemSlices(bgSlices, gapSlices, activeSlices),
    [bgSlices, gapSlices, activeSlices]
  );

  // System events dock only inside full-width (cols === 1) hosts >= 44px; re-check once if pooled
  // system siblings push a candidate host into a side-by-side column.
  const { systemSplit, columnSlots } = useMemo(() => {
    const activeCols = assignColumns(sizedActiveSlices, 0);
    const eligible = new Set(
      activeSlices.filter((s) => (activeCols.get(s.key)?.cols ?? 1) === 1 && s.heightPx >= 44).map((s) => s.key)
    );
    let split = splitSystemSlices(visibleBgSlices, activeSlices, eligible);
    let slots = assignColumns([
      ...split.pooled.map((s) => ({ key: s.key, topPx: s.topPx, heightPx: Math.max(SYSTEM_PILL_PX, s.heightPx) })),
      ...sizedActiveSlices,
    ], 0);
    let demoted = false;
    for (const hostKey of split.docked.keys()) {
      if ((slots.get(hostKey)?.cols ?? 1) > 1) {
        eligible.delete(hostKey);
        demoted = true;
      }
    }
    if (demoted) {
      split = splitSystemSlices(visibleBgSlices, activeSlices, eligible);
      slots = assignColumns([
        ...split.pooled.map((s) => ({ key: s.key, topPx: s.topPx, heightPx: Math.max(SYSTEM_PILL_PX, s.heightPx) })),
        ...sizedActiveSlices,
      ], 0);
    }
    markAbutting(activeSlices, slots);
    return { systemSplit: split, columnSlots: slots };
  }, [visibleBgSlices, activeSlices, sizedActiveSlices]);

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

  return {
    gridHeightPx,
    clampedNow,
    nowTopPx,
    backgroundCount: bgItems.length,
    lockedSlices,
    lockedBounds,
    activeSlices: sizedActiveSlices,
    pooledBackgroundSlices: systemSplit.pooled,
    columnSlots,
    dockedSystemsByKey,
    activeTicks,
    gapSlices,
    gapSystemCounts,
    reminderGroups,
  };
}
