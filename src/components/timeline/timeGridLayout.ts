import type { AppLanguage, FreeWindow } from '../../types/dayrhythm';
import { formatDurationAr } from '../../engines/rhythm/constants';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { isBackgroundTimelineItem } from './types';
import { normalizeLockedIntervals, type LockedInterval } from './timelineCollision';
import type { PxSpan } from './dayYMapper';
import { isReminderItem } from '../../engines/rhythm/reminderPins';

export const MINUTES_PER_DAY = 24 * 60;
/** Scale of free time and tasks (5 min = 10px): gaps are proportional, so they dominate the grid. */
export const GRID_PX_PER_MIN = 2;
/** Compact zoom on phones (60px/h = 5px per 5 min). */
export const COMPACT_ZOOM_PHONE = 0.5;
/** Compact zoom on PC (72px/h = 6px per 5 min). */
export const COMPACT_ZOOM_PC = 0.6;
/** Expanded zoom when a gap is focused (120px/h). */
export const EXPANDED_ZOOM = 1;
/** A free gap that already ended folds into a strip of this height. */
export const FOLDED_GAP_PX = 12;
/** Open unfolded gaps never shrink below this height. */
export const OPEN_GAP_MIN_PX = 20;
/** An expanded gap fills this share of the viewport height, whatever its duration. */
export const GAP_EXPAND_RATIO = 0.6;
/** Standalone short blocks (5–17 min) are held to this many px so the pill stays readable. */
export const PILL_MIN_PX = 18;
/** Shorter gaps never render a free slot. */
export const MIN_VISIBLE_GAP_MIN = 10;
export const PRAYER_ANCHOR_PX = 30;
export const SUHOOR_ANCHOR_PX = 28;
export const WAKE_ANCHOR_PX = 24;
export const WAKE_BLOCK_ID = 'wakeup_daily';
/** An absorbed micro-gap with no block to stretch over it is squeezed to (almost) nothing. */
const ABSORBED_PX_PER_MIN = 0.001;

const DAWN_RE = /سحور|استيقاظ|suhoor|wake/i;
const NOT_DAWN_RE = /ماء|مياه|المية|كوب|دواء|جرعة|فيتامين|مكمل|water|cup|hydration|electrolyte|medication/i;
/** Suhoor / wake anchor titles (water and medication reminders that merely mention them don't count). */
export const isDawnAnchorTitle = (title: string): boolean => DAWN_RE.test(title) && !NOT_DAWN_RE.test(title);

/** A locked anchor drawn at a fixed height over its display range. */
export interface AnchorSpan {
  id: string;
  start: number;
  end: number;
  px: number;
}

export type GridGap = FreeWindow & { folded?: boolean };

/** Everything that decides the grid's shape, computed in minutes (never from pixels). */
export interface GridStructure {
  gaps: GridGap[];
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
  overrides: Record<string, { startMin: number; durationMin: number }>,
  /** Today's current minute: gaps ending at or before it are folded. Omit to fold nothing. */
  nowMin?: number,
  pxPerMin = GRID_PX_PER_MIN
): GridStructure {
  const blockers = normalizeLockedIntervals(hardLocked);
  const active = placed
    .filter((p) => !isBackgroundTimelineItem(p) && !isReminderItem(p))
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

  // Prayers, Suhoor and naps are compact dividers. Suhoor ends where the Fajr block starts, so they never overlap.
  const fajrStart = hardLocked.find((b) => b.id === 'locked_prayer_fajr')?.startMin;
  const anchors: AnchorSpan[] = hardLocked
    .filter((b) => b.kind === 'prayer' || b.kind === 'suhoor' || b.kind === 'nap' || b.kind === 'post_fajr_sleep' || b.id === WAKE_BLOCK_ID)
    .map((b) => {
      const isSuhoor = b.kind === 'suhoor';
      let end = Math.min(MINUTES_PER_DAY, b.endMin);
      if (isSuhoor && fajrStart !== undefined && fajrStart > b.startMin) {
        if (end > fajrStart || fajrStart - end < MIN_VISIBLE_GAP_MIN) end = fajrStart;
      }
      return { id: b.id, start: Math.max(0, b.startMin), end, px: b.id === WAKE_BLOCK_ID ? WAKE_ANCHOR_PX : isSuhoor ? SUHOOR_ANCHOR_PX : PRAYER_ANCHOR_PX };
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
      else if (last.some((r) => r.kind === 'sleep' || r.kind === 'system')) absorbed.push({ start: lastEnd, end: fajrStart });
    }
  }

  const occupied = [...blockers, ...active].sort((a, b) => a.start - b.start);
  const gaps: GridGap[] = [];
  const pushGap = (startMin: number, endMin: number) => {
    const durationMin = endMin - startMin;
    if (durationMin < MIN_VISIBLE_GAP_MIN) return;
    const folded = nowMin !== undefined && endMin <= nowMin;
    gaps.push({ startMin, endMin, durationMin, label: '', ...(folded && { folded }) });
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
      (r.end - r.start) * pxPerMin < PILL_MIN_PX &&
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
  const wakePx = GRID_PX_PER_MIN * zoom;
  const foldedPx = (durationMin: number) => FOLDED_GAP_PX / durationMin;
  const spans: PxSpan[] = [];
  if (range) {
    const collapsed = (range as GridGap).folded ? foldedPx(range.durationMin) : wakePx;
    // Never below the expanded base scale (GRID_PX_PER_MIN), so expanding a long gap cannot shrink it.
    const expanded = Math.max(GRID_PX_PER_MIN, (GAP_EXPAND_RATIO * vh) / range.durationMin);
    spans.push({ start: range.startMin, end: range.endMin, pxPerMin: collapsed + (expanded - collapsed) * t });
  }
  for (const a of structure.anchors) {
    if (a.end > a.start) spans.push({ start: a.start, end: a.end, pxPerMin: a.px / (a.end - a.start) });
  }
  for (const iv of structure.absorbed) spans.push({ ...iv, pxPerMin: ABSORBED_PX_PER_MIN });
  for (const g of structure.gaps) {
    if (overlapsRange(range, g.startMin, g.endMin)) continue;
    if (g.folded) {
      spans.push({ start: g.startMin, end: g.endMin, pxPerMin: foldedPx(g.durationMin) });
    } else if (g.durationMin * wakePx < OPEN_GAP_MIN_PX) {
      spans.push({ start: g.startMin, end: g.endMin, pxPerMin: OPEN_GAP_MIN_PX / g.durationMin });
    }
  }
  for (const p of structure.pills) {
    if (overlapsRange(range, p.start, p.end)) continue;
    spans.push({ start: p.start, end: p.end, pxPerMin: PILL_MIN_PX / (p.end - p.start) });
  }
  return spans;
}

/** Headline of a free window. The window holding `nowMin` shows only the time still left in it. */
export function freeGapLabel(
  gap: { startMin: number; endMin: number },
  language: AppLanguage,
  nowMin?: number
): string {
  const active = nowMin !== undefined && nowMin >= gap.startMin && nowMin < gap.endMin;
  const left = Math.max(0, Math.round(gap.endMin - (active ? nowMin : gap.startMin)));
  if (language === 'ar') return `${formatDurationAr(left)} متاحة`;
  const h = Math.floor(left / 60);
  const mins = left % 60;
  return `${[h && `${h}h`, (mins || !h) && `${mins}m`].filter(Boolean).join(' ')} free`;
}

/**
 * First px offset ≥ `fromPx` (relative to the window's top) where a label of `labelPx` clears every
 * overlay pill. `pillTops` are relative too.
 */
export function freeLabelOffset(fromPx: number, pillTops: number[], pillPx: number, labelPx: number): number {
  let y = Math.max(0, fromPx);
  for (const top of [...pillTops].sort((a, b) => a - b)) {
    if (top < y + labelPx && top + pillPx > y) y = top + pillPx + 2;
  }
  return y;
}

/** "04:58 ص – 05:43 ص" → "04:58 – 05:43 ص" when both ends share the period, so ribbons fit on phones. */
export const compactRange = (from: string, to: string): string => {
  const [time, period] = from.split(' ');
  return period && to.endsWith(` ${period}`) ? `${time} – ${to}` : `${from} – ${to}`;
};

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
  hardLocked: DayTimelineLockedBlock[],
  /** Walls of the dragged card; pushed cards land outside them. */
  walls: LockedInterval[] = [],
  /** Merge partners of the dragged card: never pushed. */
  keep: ReadonlySet<string> = new Set()
): Displacement[] {
  const locked = [...normalizeLockedIntervals(hardLocked), ...walls];
  const taken: LockedInterval[] = [{ start: startMin, end: startMin + durationMin }];
  const out: Displacement[] = [];
  const movable = placed
    .filter((p) => p.id !== dragId && !keep.has(p.id) && !p.completed && p.durationMin > 0 && !isBackgroundTimelineItem(p))
    .sort((a, b) => a.startMin - b.startMin);
  const hit = (s: number, e: number) => (iv: LockedInterval) => iv.start < e && iv.end > s;
  // A pushed exclusive habit must not land on the partners that stay.
  const kept = placed.filter((p) => keep.has(p.id)).map((p) => ({ start: p.startMin, end: p.endMin }));

  for (const item of movable) {
    if (!taken.some(hit(item.startMin, item.startMin + item.durationMin))) continue;
    const footMin = item.durationMin;
    let cand = item.startMin;
    let blocker: LockedInterval | undefined;
    const solid = item.habit?.lockMerge ? [...taken, ...locked, ...kept] : [...taken, ...locked];
    while ((blocker = solid.find(hit(cand, cand + footMin)))) {
      cand = blocker.end;
    }
    if (cand + footMin > MINUTES_PER_DAY) continue;
    taken.push({ start: cand, end: cand + footMin });
    out.push({ item, startMin: cand });
  }
  return out;
}
