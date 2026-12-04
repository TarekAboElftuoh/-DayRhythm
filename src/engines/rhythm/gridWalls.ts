/**
 * What a dragged timeline card cannot cross. For a habit: prayer, sleep, naps, Suhoor (unless allowed) and
 * every pinned habit it may not overlap. Flexible habits, events and tasks are not walls.
 * Event and task drags keep the grid's locked blocks only.
 */
import { normalizeLockedIntervals, type LockedInterval } from '../../components/timeline/timelineCollision';
import { canOverlap } from './habitOverlap';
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
    // Where two habits already share minutes, a third never enters.
    for (let i = 0; i < others.length; i++) {
      for (let j = i + 1; j < others.length; j++) {
        const startMin = Math.max(others[i].startMin, others[j].startMin);
        const endMin = Math.min(others[i].endMin, others[j].endMin);
        if (endMin > startMin) spans.push({ startMin, endMin });
      }
    }
  }
  return normalizeLockedIntervals(spans);
}

/** Cards a move of `item` must never push: the habits it is allowed to share time with. */
export function overlapPartnerIds(item: DayTimelinePlacedItem, placed: DayTimelinePlacedItem[]): Set<string> {
  const habit = item.habit;
  if (!habit) return new Set();
  return new Set(placed.filter((p) => p.habit && p.id !== item.id && canOverlap(habit, p.habit)).map((p) => p.id));
}
