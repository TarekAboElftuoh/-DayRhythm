import type { FreeWindow } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { isBackgroundTimelineItem } from './types';
import { normalizeLockedIntervals, type LockedInterval } from './timelineCollision';
import type { PxSpan } from './dayYMapper';
import { PX_PER_MIN } from './useTimelineDrag';

export const MINUTES_PER_DAY = 24 * 60;
/** Idle gaps collapse to this many px by default (like the sleep cap); never taller than their natural height. */
export const GAP_COLLAPSED_PX = 24;
/** An expanded gap fills this share of the viewport height, whatever its duration. */
export const GAP_EXPAND_RATIO = 0.6;
/** Standalone short blocks (5–17 min) are held to this many px so the pill stays readable. */
export const PILL_MIN_PX = 18;
/** Visual free-slot minimum on the grid (5–14 min gaps render instead of leaving dark holes). */
export const VISUAL_GAP_MIN_MIN = 5;

/** Everything that decides the grid's shape, computed in minutes (never from pixels). */
export interface GridStructure {
  gaps: FreeWindow[];
  /** Standalone active items too short for their own height: they get a PILL_MIN_PX floor. */
  pills: LockedInterval[];
}

const clampPointSpanToBlockers = (
  start: number,
  dur: number,
  blockers: LockedInterval[]
): LockedInterval[] => {
  let s = start;
  let e = Math.min(MINUTES_PER_DAY, s + dur);
  for (const b of blockers) {
    if (b.end <= s) continue;
    if (b.start >= e) break;
    if (b.start <= s && b.end > s) {
      s = b.end;
      e = Math.min(MINUTES_PER_DAY, s + dur);
    } else if (b.start > s && b.start < e) {
      e = b.start;
    }
  }
  return e > s ? [{ start: s, end: e }] : [];
};

export function buildGridStructure(
  hardLocked: DayTimelineLockedBlock[],
  placed: DayTimelinePlacedItem[],
  overrides: Record<string, { startMin: number; durationMin: number }>
): GridStructure {
  const blockers = normalizeLockedIntervals(hardLocked);
  const active = placed
    .filter((p) => !isBackgroundTimelineItem(p))
    .flatMap((item) => {
      const ov = overrides[item.id];
      const startMin = ov ? ov.startMin : item.startMin;
      const rawDur = ov ? ov.durationMin : item.durationMin;
      const s = ((startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
      if (item.dayTaskId && rawDur === 0) return clampPointSpanToBlockers(s, 15, blockers);
      const e = s + Math.max(1, rawDur);
      if (e <= MINUTES_PER_DAY) return [{ start: s, end: e }];
      const tail = Math.min(MINUTES_PER_DAY, e - MINUTES_PER_DAY);
      return tail > 0
        ? [{ start: s, end: MINUTES_PER_DAY }, { start: 0, end: tail }]
        : [{ start: s, end: MINUTES_PER_DAY }];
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

export const overlapsRange = (range: FreeWindow | null, start: number, end: number): boolean =>
  range !== null && start < range.endMin && end > range.startMin;

/**
 * Pixel spans for the mapper. The expanded range (tweened by t) takes one span over its whole length,
 * and every gap or pill that touches that range is dropped, so a block dropped inside keeps the
 * expanded scale instead of splitting the focus.
 */
export function buildSpans(structure: GridStructure, range: FreeWindow | null, t: number, zoom: number, vh: number): PxSpan[] {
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
