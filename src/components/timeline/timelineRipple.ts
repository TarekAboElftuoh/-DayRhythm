import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { isLiveMagnetHabit } from './dragDisplacement';
import { MINUTES_PER_DAY, normalizeLockedIntervals, type LockedInterval } from './timelineCollision';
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
 * Shifts all subsequent non-locked user blocks on the same day by `+shiftMin`
 * (aligned to `stepMin`), jumping cleanly over locked prayer/sleep anchors.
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

  const following = placedBlocks
    .filter((p) => p.id !== anchorItem.id && !isBackgroundTimelineItem(p) && !isLiveMagnetHabit(p) && p.startMin >= anchorItem.startMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const changes: RippleShiftChange[] = [];
  let prevOrigEnd = -1;
  let prevNewEnd = -1;

  for (const item of following) {
    const isPoint = Boolean(item.dayTaskId && item.durationMin === 0);
    const footDur = isPoint ? stepMin : Math.max(stepMin, snapToStep(item.durationMin, stepMin));
    const baseTarget = snapToStep(item.startMin + shiftMin, stepMin);
    const minStart = item.startMin >= prevOrigEnd ? Math.max(baseTarget, prevNewEnd) : baseTarget;
    const nextStart = placeForwardAvoidingLocked(minStart, footDur, locked, stepMin);

    if (nextStart !== null && nextStart !== item.startMin) {
      changes.push({
        item,
        prevStartMin: item.startMin,
        nextStartMin: nextStart,
        durationMin: item.durationMin,
      });
      prevOrigEnd = Math.max(prevOrigEnd, item.startMin + footDur);
      prevNewEnd = Math.max(prevNewEnd, nextStart + footDur);
    } else {
      prevOrigEnd = Math.max(prevOrigEnd, item.startMin + footDur);
      prevNewEnd = Math.max(prevNewEnd, item.startMin + footDur);
    }
  }

  return changes;
}
