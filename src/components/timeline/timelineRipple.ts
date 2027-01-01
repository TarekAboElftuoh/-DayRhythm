import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { isFixedEvent } from '../../engines/rhythm/cascadeReplan';
import { offsetIn, overlapGroups, sharesNow } from '../../engines/rhythm/overlapGroups';
import { isLiveMagnetHabit } from './dragDisplacement';
import { MINUTES_PER_DAY, normalizeLockedIntervals, type LockedInterval } from './timelineCollision';
import { isReminderItem } from '../../engines/rhythm/reminderPins';
import { isBackgroundTimelineItem } from './types';

export interface RippleShiftChange {
  item: DayTimelinePlacedItem;
  prevStartMin: number;
  nextStartMin: number;
  durationMin: number;
}

export interface RippleShiftPreset { shiftMin: number; changes: RippleShiftChange[] }

function snapToStep(min: number, stepMin: number): number {
  return Math.round(min / stepMin) * stepMin;
}

function snapUpToStep(min: number, stepMin: number): number {
  return Math.ceil(min / stepMin) * stepMin;
}

function placeForwardAvoidingLocked(
  minStart: number,
  footDur: number,
  locked: LockedInterval[],
  stepMin: number
): number | null {
  let cand = snapUpToStep(Math.max(0, minStart), stepMin);
  for (;;) {
    if (cand + footDur > MINUTES_PER_DAY) return null;
    const blocker = locked.find((iv) => iv.end > cand && iv.start < cand + footDur);
    if (!blocker) return cand;
    const jumped = snapUpToStep(blocker.end, stepMin);
    if (jumped <= cand) return null;
    cand = jumped;
  }
}

/**
 * Shifts all subsequent non-locked user blocks on the same day by `+shiftMin` (aligned to `stepMin`), jumping
 * over prayer/sleep anchors and over cards that stay. A card with no room left stays too, so none lands on it.
 */
export function rippleShiftFollowingBlocks(params: {
  anchorItem: Pick<DayTimelinePlacedItem, 'id' | 'startMin'>;
  placedBlocks: DayTimelinePlacedItem[];
  lockedBlocks: DayTimelineLockedBlock[];
  shiftMin?: number;
  stepMin?: number;
}): RippleShiftChange[] {
  const { anchorItem, placedBlocks, lockedBlocks, shiftMin = 15, stepMin = 5 } = params;
  const locked = normalizeLockedIntervals(lockedBlocks.filter(isBlockingAnchor));
  const footOf = (p: DayTimelinePlacedItem) => Math.max(stepMin, snapUpToStep(p.durationMin, stepMin));

  const endOf = (p: DayTimelinePlacedItem) => p.startMin + (p.durationMin || stepMin);

  const solid = placedBlocks.filter((p) => !isBackgroundTimelineItem(p) && !isReminderItem(p));
  const following = solid
    .filter((p) => p.id !== anchorItem.id && !p.completed && !isLiveMagnetHabit(p) && !isFixedEvent(p) && p.startMin >= anchorItem.startMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const fixed = solid.filter((p) => !p.completed && (isFixedEvent(p) || isLiveMagnetHabit(p)));
  const groups = overlapGroups(following, footOf, stepMin);
  // Laid over something that never moves: they stay with it. Each pass can only add to `stuck`, so this ends.
  const stuck = new Set(groups.filter((g) => g.items.some((i) => fixed.some((p) => sharesNow(p, i, footOf)))));
  for (;;) {
    const moving = groups.filter((g) => !stuck.has(g));
    const movingItems = new Set(moving.flatMap((g) => g.items));
    const staying = solid.filter((p) => !movingItems.has(p));
    const changes: RippleShiftChange[] = [];
    let prevOrigEnd = -1;
    let prevNewEnd = -1;
    let blocked = false;

    for (const group of moving) {
      const { items, startMin, foot } = group;
      const origEnd = Math.max(...items.map(endOf));
      const baseTarget = snapToStep(startMin + shiftMin, stepMin);
      const minStart = startMin >= prevOrigEnd ? Math.max(baseTarget, prevNewEnd) : baseTarget;
      // Cards that already shared time with this one may keep doing so.
      const walls = staying
        .filter((p) => p.startMin >= origEnd || endOf(p) <= startMin)
        .map((p) => ({ start: p.startMin, end: p.startMin + footOf(p) }));
      const nextStart = placeForwardAvoidingLocked(minStart, foot, [...locked, ...walls], stepMin);
      if (nextStart === null) {
        stuck.add(group);
        blocked = true;
        break;
      }
      for (const item of items) {
        const nextStartMin = nextStart + offsetIn(group, item, stepMin);
        if (nextStartMin !== item.startMin) changes.push({ item, prevStartMin: item.startMin, nextStartMin, durationMin: item.durationMin });
      }
      prevOrigEnd = Math.max(prevOrigEnd, origEnd);
      prevNewEnd = Math.max(prevNewEnd, nextStart + foot);
    }
    if (!blocked) return changes;
  }
}
