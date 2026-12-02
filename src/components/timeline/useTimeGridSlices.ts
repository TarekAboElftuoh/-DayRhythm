import { useMemo } from 'react';
import type { FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelineModel } from '../../engines/lifeRhythmEngine';
import { isSystemBlockId } from '../../engines/rhythm/timelineTypes';
import type { DockedSystemView } from './TimeBlockCard';
import { buildFocusTicks, type FocusTick } from './TimeGridLayers';
import { assignColumns, splitSystemSlices } from './timelineColumns';
import type { DayYMapper } from './dayYMapper';
import { isBackgroundTimelineItem, type BackgroundGridItem } from './types';
import { clampVisualSliceToLocked, type VisualLockedBound } from './timelineCollision';
import { MINUTES_PER_DAY, overlapsRange, type GridStructure } from './timeGridLayout';

const EMPTY_TICKS: FocusTick[] = [];
export const isBackgroundLockedBlock = (blk: DayTimelineLockedBlock): boolean => isSystemBlockId(blk.id);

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
  nowMinutes: number;
  showBackgroundEvents: boolean;
  optimisticOverrides: Record<string, { startMin: number; durationMin: number }>;
  focusRange: FreeWindow | null;
  ticksVisible: boolean;
}) {
  const gridHeightPx = yMap.gridHeightPx;
  const clampedNow = ((Math.round(nowMinutes) % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const nowTopPx = yMap.minToY(clampedNow);

  const bgItems = useMemo<BackgroundGridItem[]>(() => [
    ...model.lockedBlocks.filter(isBackgroundLockedBlock).map((b) => ({
      id: b.id, title: b.titleAr, emoji: b.emoji, startMin: b.startMin, endMin: b.endMin, durationMin: b.durationMin, subtitleAr: b.subtitleAr,
    })),
    ...model.placedBlocks.filter(isBackgroundTimelineItem).map((p) => ({
      id: p.id, title: p.title, emoji: p.emoji, startMin: p.startMin, endMin: p.endMin, durationMin: p.durationMin, subtitleAr: p.subtitleAr,
    })),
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

  return {
    gridHeightPx,
    clampedNow,
    nowTopPx,
    backgroundCount: bgItems.length,
    lockedSlices,
    lockedBounds,
    activeSlices,
    pooledBackgroundSlices: systemSplit.pooled,
    columnSlots,
    dockedSystemsByKey,
    activeTicks,
    gapSlices,
  };
}
