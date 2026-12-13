import type { ResolvedHabitPlacement } from '../../types/dayrhythm';

// Card order: now and upcoming → missed earlier today → flexible → not due → done (unless still held in place).
const rankOf = (r: ResolvedHabitPlacement, missed: boolean, held?: ReadonlySet<string>): number =>
  r.completedToday && !held?.has(r.habit.id) ? 4 : !r.dueToday ? 3 : !r.slot ? 2 : missed ? 1 : 0;

/**
 * Display order only. Times count from wake, so a 12:30 AM habit comes last; ties keep their input order.
 * Without `nowMin` (or before wake) nothing counts as missed.
 */
export function orderHabitsForDisplay(
  items: ResolvedHabitPlacement[],
  wakeMin: number,
  held?: ReadonlySet<string>,
  nowMin?: number,
): ResolvedHabitPlacement[] {
  const sinceWake = (min: number) => (((min - wakeMin) % 1440) + 1440) % 1440;
  const now = nowMin === undefined || nowMin < wakeMin ? 0 : sinceWake(nowMin);
  return items
    .map((item, index) => {
      const slot = item.slot;
      const start = slot ? sinceWake(slot.startMin) : 0;
      const missed = Boolean(slot) && now > 0 && start + Math.max(1, slot!.endMin - slot!.startMin) <= now;
      const rank = rankOf(item, missed, held);
      return { item, index, rank, at: rank <= 1 ? start : 0 };
    })
    .sort((a, b) => a.rank - b.rank || a.at - b.at || a.index - b.index)
    .map((x) => x.item);
}

/** Header count: only habits due today. */
export function countDueHabits(items: ResolvedHabitPlacement[]): { done: number; total: number } {
  const due = items.filter((r) => r.dueToday);
  return { done: due.filter((r) => r.completedToday).length, total: due.length };
}
