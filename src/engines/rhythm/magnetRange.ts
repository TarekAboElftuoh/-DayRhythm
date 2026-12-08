/** Range-anchored habits: from "after A" to "before B". Width is B − A each day; it never splits a prayer. */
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

/** Today's span of a range habit, or why it has none (unplaced and silent). `hard` is what the habit may never enter. */
export function resolveRangeSlot(magnet: RangeMagnet, ctx: MagnetDayContext, hard: LockedInterval[]): RangeSlot {
  const a = resolveAnchorEdge(magnet, ctx);
  const b = resolveAnchorEdge({ period: magnet.untilPeriod, edge: 'before' }, ctx);
  const fail = (reasonAr: string): RangeSlot => ({ startMin: 0, endMin: 0, blocked: noSlot(reasonAr) });
  if (a.min === null) return fail(a.reasonAr);
  if (b.min === null) return fail(b.reasonAr);
  const startMin = a.min + (magnet.offsetMin ?? 0);
  const endMin = Math.min(b.min - (magnet.untilOffsetMin ?? 0), 1440);
  const slot = { startMin, endMin };
  if (startMin >= 1440) return { ...slot, blocked: OUT_OF_DAY };
  if (endMin <= startMin) return { ...slot, endMin: startMin, blocked: noSlot('نهاية النافذة قبل بدايتها اليوم') };
  if (endMin - startMin < MIN_RANGE_MIN) return { ...slot, blocked: noSlot('النافذة بين المرساتين أقل من 5 دقائق') };
  return { ...slot, blocked: findLockedCollision(startMin, endMin, hard) };
}
