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
/** Shorter gaps never render a free slot. */
export const MIN_VISIBLE_GAP_MIN = 10;
export const PRAYER_ANCHOR_PX = 38;
export const SUHOOR_ANCHOR_PX = 36;
/** An absorbed micro-gap with no block to stretch over it is squeezed to (almost) nothing. */
const ABSORBED_PX_PER_MIN = 0.001;

const DAWN_RE = /سحور|استيقاظ|suhoor|wake/i;
const NOT_DAWN_RE = /ماء|مياه|المية|دواء|جرعة|فيتامين|مكمل|water|medication/i;
/** Suhoor / wake anchor titles (water and medication reminders that merely mention them don't count). */
export const isDawnAnchorTitle = (title: string): boolean => DAWN_RE.test(title) && !NOT_DAWN_RE.test(title);

/** A locked anchor drawn at a fixed height over its display range. */
export interface AnchorSpan {
  id: string;
  start: number;
  end: number;
  px: number;
}

/** Everything that decides the grid's shape, computed in minutes (never from pixels). */
export interface GridStructure {
  gaps: FreeWindow[];
  /** Standalone active items too short for their own height: they get a PILL_MIN_PX floor. */
  pills: LockedInterval[];
  anchors: AnchorSpan[];
  /** Wake items stretched (visually only) up to Fajr: item id → display end minute. */
  displayEnds: Record<string, number>;
  /** Empty micro-gaps before Fajr that no card can stretch over (after sleep). */
  absorbed: LockedInterval[];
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
    .flatMap((item): Array<LockedInterval & { item?: DayTimelinePlacedItem }> => {
      const ov = overrides[item.id];
      const startMin = ov ? ov.startMin : item.startMin;
      const rawDur = ov ? ov.durationMin : item.durationMin;
      const s = ((startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
      if (item.dayTaskId && rawDur === 0) return clampPointSpanToBlockers(s, 15, blockers);
      const e = s + Math.max(1, rawDur);
      if (e <= MINUTES_PER_DAY) return [{ start: s, end: e, item }];
      const tail = Math.min(MINUTES_PER_DAY, e - MINUTES_PER_DAY);
      return tail > 0
        ? [{ start: s, end: MINUTES_PER_DAY }, { start: 0, end: tail }]
        : [{ start: s, end: MINUTES_PER_DAY }];
    });

  // Prayers and Suhoor are compact dividers. Suhoor ends where the Fajr block starts, so they never overlap.
  const fajrStart = hardLocked.find((b) => b.id === 'locked_prayer_fajr')?.startMin;
  const anchors: AnchorSpan[] = hardLocked
    .filter((b) => b.kind === 'prayer' || b.kind === 'suhoor')
    .map((b) => {
      const isSuhoor = b.kind === 'suhoor';
      let end = Math.min(MINUTES_PER_DAY, b.endMin);
      if (isSuhoor && fajrStart !== undefined && fajrStart > b.startMin) {
        if (end > fajrStart || fajrStart - end < MIN_VISIBLE_GAP_MIN) end = fajrStart;
      }
      return { id: b.id, start: Math.max(0, b.startMin), end, px: isSuhoor ? SUHOOR_ANCHOR_PX : PRAYER_ANCHOR_PX };
    });

  const displayEnds: Record<string, number> = {};
  const absorbed: LockedInterval[] = [];
  if (fajrStart !== undefined) {
    const before = [
      ...active.map((a) => ({ end: a.end, item: a.item, kind: 'active' })),
      ...hardLocked.map((b) => ({ end: b.endMin % MINUTES_PER_DAY, item: undefined, kind: b.kind as string })),
    ].filter((r) => r.end <= fajrStart);
    const lastEnd = Math.max(0, ...before.map((r) => r.end));
    const hole = fajrStart - lastEnd;
    if (hole > 0 && hole < MIN_VISIBLE_GAP_MIN) {
      const last = before.filter((r) => r.end === lastEnd);
      const wake = last.find((r) => r.item && isDawnAnchorTitle(r.item.title))?.item;
      if (wake) displayEnds[wake.id] = fajrStart;
      else if (last.some((r) => r.kind === 'sleep')) absorbed.push({ start: lastEnd, end: fajrStart });
    }
  }

  const occupied = [...blockers, ...active].sort((a, b) => a.start - b.start);
  const gaps: FreeWindow[] = [];
  const pushGap = (startMin: number, endMin: number) => {
    const durationMin = endMin - startMin;
    if (durationMin >= MIN_VISIBLE_GAP_MIN) gaps.push({ startMin, endMin, durationMin, label: '' });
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
  return { gaps, pills, anchors, displayEnds, absorbed };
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
  for (const a of structure.anchors) {
    if (a.end > a.start) spans.push({ start: a.start, end: a.end, pxPerMin: a.px / (a.end - a.start) });
  }
  for (const iv of structure.absorbed) spans.push({ ...iv, pxPerMin: ABSORBED_PX_PER_MIN });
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

export const snapTo5 = (min: number): number => Math.round(min / 5) * 5;

export interface Displacement {
  item: DayTimelinePlacedItem;
  startMin: number;
}

/**
 * Movable siblings that collide with the dropped card are pushed after it (cascading), jumping over
 * locked anchors. Completed, background and zero-duration items stay; a push past midnight is skipped.
 */
export function computeDragDisplacement(
  dragId: string,
  startMin: number,
  durationMin: number,
  placed: DayTimelinePlacedItem[],
  hardLocked: DayTimelineLockedBlock[]
): Displacement[] {
  const locked = normalizeLockedIntervals(hardLocked);
  const taken: LockedInterval[] = [{ start: startMin, end: startMin + durationMin }];
  const out: Displacement[] = [];
  const movable = placed
    .filter((p) => p.id !== dragId && !p.completed && p.durationMin > 0 && !isBackgroundTimelineItem(p))
    .sort((a, b) => a.startMin - b.startMin);
  const hit = (s: number, e: number) => (iv: LockedInterval) => iv.start < e && iv.end > s;

  for (const item of movable) {
    if (!taken.some(hit(item.startMin, item.startMin + item.durationMin))) continue;
    let cand = item.startMin;
    let blocker: LockedInterval | undefined;
    while ((blocker = [...taken, ...locked].find(hit(cand, cand + item.durationMin)))) {
      cand = Math.ceil(blocker.end / 5) * 5;
    }
    if (cand + item.durationMin > MINUTES_PER_DAY) continue;
    taken.push({ start: cand, end: cand + item.durationMin });
    out.push({ item, startMin: cand });
  }
  return out;
}
