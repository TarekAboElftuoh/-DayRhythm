/** Range-anchored habits fill a free gap between "after A" and "before B". */
import type { HabitMagnet, HabitMagnetPeriod } from '../../types/dayrhythm';
import { resolveAnchorEdge, type MagnetDayContext } from './anchorMatrix';
import { OUT_OF_DAY } from './anchorSpace';
import { findLockedCollision } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';

export const MIN_RANGE_MIN = 5;

/** Alert length: the pinned slot's own width (a range habit's is today's gap), else the saved duration. */
export const slotLengthMin = (slot: { startMin: number; endMin: number } | undefined, saved: number): number =>
  slot && slot.endMin > slot.startMin ? slot.endMin - slot.startMin : saved;

export type RangeMagnet = HabitMagnet & { untilPeriod: HabitMagnetPeriod };

/** A reminder is a point at A, so only a timed habit spans a range. */
export const isRangeMagnet = (magnet: HabitMagnet | undefined, reminderOnly?: boolean): magnet is RangeMagnet =>
  Boolean(magnet?.untilPeriod && magnet.edge === 'after' && !reminderOnly);

/** The range fields that survive a change of gap; empty once the side is no longer "after". */
export const keepRange = (from: HabitMagnet, edge: HabitMagnet['edge']): Pick<HabitMagnet, 'untilPeriod' | 'untilOffsetMin'> =>
  from.untilPeriod && edge === 'after'
    ? { untilPeriod: from.untilPeriod, ...(from.untilOffsetMin ? { untilOffsetMin: from.untilOffsetMin } : {}) }
    : {};

const noSlot = (reasonAr: string): LockedInterval => ({ kind: 'anchor_unavailable', startMin: 0, endMin: 0, reasonAr });

export interface RangeSlot { startMin: number; endMin: number; blocked: LockedInterval | null }

type Span = Pick<RangeSlot, 'startMin' | 'endMin'>;

function subtractIntervals(startMin: number, endMin: number, blocks: readonly Span[]): Span[] {
  const clamped = blocks
    .map((block) => ({ startMin: Math.max(startMin, block.startMin), endMin: Math.min(endMin, block.endMin) }))
    .filter((block) => block.endMin > block.startMin)
    .sort((a, b) => a.startMin - b.startMin);
  const gaps: Span[] = [];
  let cursor = startMin;
  for (const block of clamped) {
    if (block.startMin > cursor) gaps.push({ startMin: cursor, endMin: block.startMin });
    cursor = Math.max(cursor, block.endMin);
  }
  if (cursor < endMin) gaps.push({ startMin: cursor, endMin });
  return gaps;
}

/** Today's span of a range habit, or why it has none (unplaced and silent). `hard` is what the habit may never enter. */
export function resolveRangeSlot(
  magnet: RangeMagnet, ctx: MagnetDayContext, hard: LockedInterval[], habitBlocks: LockedInterval[] = [],
  resize?: { durationMin: number; preferStartMin?: number }
): RangeSlot {
  const a = resolveAnchorEdge(magnet, ctx);
  const b = resolveAnchorEdge({ period: magnet.untilPeriod, edge: 'before' }, ctx);
  const fail = (reasonAr: string): RangeSlot => ({ startMin: 0, endMin: 0, blocked: noSlot(reasonAr) });
  if (a.min === null) return fail(a.reasonAr);
  if (b.min === null) return fail(b.reasonAr);
  const winStart = a.min + (magnet.offsetMin ?? 0);
  const winEnd = Math.min(b.min - (magnet.untilOffsetMin ?? 0), 1440);
  const slot = { startMin: winStart, endMin: winEnd };
  if (winStart >= 1440) return { ...slot, blocked: OUT_OF_DAY };
  if (winEnd <= winStart) return { ...slot, endMin: winStart, blocked: noSlot('نهاية النافذة قبل بدايتها اليوم') };
  const minMin = resize ? Math.min(MIN_RANGE_MIN, resize.durationMin) : MIN_RANGE_MIN;
  if (winEnd - winStart < minMin) return { ...slot, blocked: noSlot(`النافذة بين المرساتين أقل من ${minMin} دقائق`) };

  const width = (gap: Span) => gap.endMin - gap.startMin;
  const viable = subtractIntervals(winStart, winEnd, [...hard, ...habitBlocks]).filter((gap) => width(gap) >= minMin);
  if (viable.length === 0) {
    const hardLeavesGap = subtractIntervals(winStart, winEnd, hard).some((gap) => width(gap) >= minMin);
    return { ...slot, blocked: findLockedCollision(winStart, winEnd, hardLeavesGap ? habitBlocks : hard) };
  }

  if (resize) {
    const { durationMin, preferStartMin } = resize;
    if (preferStartMin !== undefined) {
      for (const gap of viable) {
        const startMin = Math.max(gap.startMin, preferStartMin);
        if (gap.endMin - startMin >= durationMin) return { startMin, endMin: startMin + durationMin, blocked: null };
      }
    }
    const firstFit = viable.find((gap) => width(gap) >= durationMin);
    if (firstFit) return { startMin: firstFit.startMin, endMin: firstFit.startMin + durationMin, blocked: null };
  }

  const best = viable.reduce((largest, gap) => width(gap) > width(largest) ? gap : largest);
  return { ...best, blocked: null };
}
