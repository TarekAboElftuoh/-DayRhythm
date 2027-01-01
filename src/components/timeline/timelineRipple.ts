import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { isFixedEvent } from '../../engines/rhythm/cascadeReplan';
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

  // Each pass can only add to `stuck`, so this ends after at most one pass per card.
  const stuck = new Set<string>();
  for (;;) {
    const moving = following.filter((p) => !stuck.has(p.id));
    const staying = solid.filter((p) => !moving.includes(p));
    const changes: RippleShiftChange[] = [];
    let prevOrigEnd = -1;
    let prevNewEnd = -1;
    let blocked: string | null = null;

    for (const item of moving) {
      const footDur = footOf(item);
      const origEnd = endOf(item);
      const baseTarget = snapToStep(item.startMin + shiftMin, stepMin);
      const minStart = item.startMin >= prevOrigEnd ? Math.max(baseTarget, prevNewEnd) : baseTarget;
      // Cards that already shared time with this one may keep doing so.
      const walls = staying
        .filter((p) => p.startMin >= origEnd || endOf(p) <= item.startMin)
        .map((p) => ({ start: p.startMin, end: p.startMin + footOf(p) }));
      const nextStart = placeForwardAvoidingLocked(minStart, footDur, [...locked, ...walls], stepMin);
      if (nextStart === null) {
        blocked = item.id;
        break;
      }
      if (nextStart !== item.startMin) {
        changes.push({ item, prevStartMin: item.startMin, nextStartMin: nextStart, durationMin: item.durationMin });
      }
      prevOrigEnd = Math.max(prevOrigEnd, origEnd);
      prevNewEnd = Math.max(prevNewEnd, nextStart + footDur);
    }
    if (!blocked) return changes;
    stuck.add(blocked);
  }
}
