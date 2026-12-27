import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { POINT_TASK_SPAN_MIN } from '../../engines/rhythm/dayTaskPlacement';
import { isReminderItem } from '../../engines/rhythm/reminderPins';
import { MINUTES_PER_DAY, normalizeLockedIntervals, type LockedInterval } from './timelineCollision';
import { isBackgroundTimelineItem } from './types';

export const snapTo5 = (min: number): number => Math.round(min / 5) * 5;

export interface Displacement {
  item: DayTimelinePlacedItem;
  startMin: number;
}

const spanOf = (durationMin: number): number => durationMin === 0 ? POINT_TASK_SPAN_MIN : durationMin;

/** Live magnet-linked habits track their anchor edge and must never be silently displaced. */
export const isLiveMagnetHabit = (p: DayTimelinePlacedItem): boolean =>
  Boolean(p.habit?.magnet && !p.habit.fixedTime24 && !p.isTodayOverride);

/** Push colliding movable siblings and skip locked minutes. A push past midnight is skipped. */
export function computeDragDisplacement(
  dragId: string,
  startMin: number,
  durationMin: number,
  placed: DayTimelinePlacedItem[],
  hardLocked: DayTimelineLockedBlock[],
  /** Walls of the dragged card; pushed cards land outside them. */
  walls: LockedInterval[] = [],
  /** Overlap partners of the dragged card: never pushed. */
  keep: ReadonlySet<string> = new Set(),
  taskWalls?: (task: DayTimelinePlacedItem) => LockedInterval[]
): Displacement[] {
  const locked = [...normalizeLockedIntervals(hardLocked), ...walls];
  const taken: LockedInterval[] = [{ start: startMin, end: startMin + spanOf(durationMin) }];
  const out: Displacement[] = [];
  const movable = placed.filter((p) =>
    p.id !== dragId && !keep.has(p.id) && !p.completed && !isReminderItem(p) && !isBackgroundTimelineItem(p) &&
    !isLiveMagnetHabit(p) && !(p.allowOverlap && (p.kind === 'event' || p.kind === 'task'))
  ).sort((a, b) => a.startMin - b.startMin);
  const hit = (s: number, e: number) => (iv: LockedInterval) => iv.start < e && iv.end > s;
  // A pushed exclusive habit must not land on the partners that stay.
  const kept = placed.filter((p) => keep.has(p.id)).map((p) => ({
    start: p.startMin, end: p.startMin + spanOf(p.durationMin),
  }));

  for (const item of movable) {
    const footMin = spanOf(item.durationMin);
    if (!taken.some(hit(item.startMin, item.startMin + footMin))) continue;
    let cand = item.startMin;
    let blocker: LockedInterval | undefined;
    const solid = [...taken, ...locked];
    if (item.habit?.lockMerge) solid.push(...kept);
    if (item.kind === 'task' && taskWalls) solid.push(...taskWalls(item));
    while ((blocker = solid.find(hit(cand, cand + footMin)))) {
      cand = blocker.end;
    }
    if (cand + footMin > MINUTES_PER_DAY) continue;
    taken.push({ start: cand, end: cand + footMin });
    out.push({ item, startMin: cand });
  }
  return out;
}
