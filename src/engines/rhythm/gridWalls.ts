/**
 * What a dragged timeline card cannot cross. For a habit: prayer, sleep, naps, Suhoor (unless allowed), every
 * pinned habit it may not merge with, and minutes already full. Flexible habits, events and tasks are not walls.
 * Tasks use the grid's hard locks and the engine's hard intervals. Events use the grid's locks.
 */
import { normalizeLockedIntervals, type LockedInterval } from '../../components/timeline/timelineCollision';
import { canOverlap, crowdedSpans, MAX_MERGED_HABITS } from './habitOverlap';
import { isReminderItem } from './reminderPins';
import {
  isBlockingAnchor, type DayTimelineLockedBlock, type DayTimelineModel, type DayTimelinePlacedItem,
} from './timelineTypes';

/** Moved today, fixed time or linked: the engine keeps its minute, so it stands in the way. */
const isPinned = (p: DayTimelinePlacedItem): boolean =>
  Boolean(p.isTodayOverride || p.habit?.fixedTime24 || p.habit?.magnet);

type WallModel = Pick<DayTimelineModel, 'placedBlocks' | 'hardIntervals'>;

export function wallsFor(
  item: DayTimelinePlacedItem,
  model: WallModel,
  hardLocked: DayTimelineLockedBlock[]
): LockedInterval[] {
  if (item.kind === 'task') {
    return normalizeLockedIntervals([...hardLocked, ...(model.hardIntervals ?? [])]);
  }
  const habit = item.habit;
  if (item.kind !== 'habit' || !habit) return normalizeLockedIntervals(hardLocked);

  const suhoorOpen = habit.suhoorPolicy === 'allow';
  const hard = [
    ...hardLocked.filter((b) => isBlockingAnchor(b) && !(suhoorOpen && b.kind === 'suhoor')),
    // The engine's own ranges, so a card stopped here is never refused afterwards.
    ...(model.hardIntervals ?? [])
      .filter((i) => !(suhoorOpen && i.kind === 'suhoor'))
      .map((i) => ({ startMin: i.startMin, endMin: i.endMin })),
  ];
  const spans = hard.map((b) => ({ startMin: b.startMin, endMin: b.endMin }));

  // A reminder takes no time, so no habit stands in its way.
  if (!habit.reminderOnly) {
    const others = model.placedBlocks.filter(
      (p) => p.kind === 'habit' && p.habit && p.habit.id !== habit.id && !p.habit.reminderOnly && p.durationMin > 0
    );
    for (const p of others) {
      if (isPinned(p) && !canOverlap(habit, p.habit!)) spans.push({ startMin: p.startMin, endMin: p.endMin });
    }
    // Where the cap is already reached, no further habit enters.
    spans.push(...crowdedSpans(others, MAX_MERGED_HABITS));
  }
  return normalizeLockedIntervals(spans);
}

/** Cards allowed to share time with `item` anywhere it moves. */
export function overlapPartnerIds(item: DayTimelinePlacedItem, placed: DayTimelinePlacedItem[]): Set<string> {
  if (item.allowOverlap) {
    return new Set(placed.filter((p) => p.id !== item.id && (
      p.kind === 'task' || (p.kind === 'habit' && !p.habit?.lockMerge && !isReminderItem(p)) ||
      (item.kind === 'event' && p.kind === 'event' && p.allowOverlap)
    )).map((p) => p.id));
  }
  const habit = item.habit;
  if (!habit) return new Set();
  return new Set(placed.filter((p) => p.habit && p.id !== item.id && canOverlap(habit, p.habit)).map((p) => p.id));
}

/**
 * Flexible habits a drop merges onto. The engine would re-place them around the dropped (now pinned) card,
 * so the drop also pins each one where it is.
 */
export function mergedFlexiblePartners(
  item: DayTimelinePlacedItem,
  drop: { startMin: number; durationMin: number },
  placed: DayTimelinePlacedItem[]
): DayTimelinePlacedItem[] {
  if (!item.habit || item.habit.reminderOnly) return [];
  const partners = overlapPartnerIds(item, placed);
  return placed.filter(
    (p) => partners.has(p.id) && !isPinned(p) && !p.completed && !p.habit!.reminderOnly &&
      p.startMin < drop.startMin + drop.durationMin && drop.startMin < p.endMin
  );
}
