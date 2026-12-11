import type { ResolvedHabitPlacement } from '../../types/dayrhythm';

// Card order: due by time → flexible → not due → done (unless still held in place).
const rankOf = (r: ResolvedHabitPlacement, held?: ReadonlySet<string>): number =>
  r.completedToday && !held?.has(r.habit.id) ? 3 : !r.dueToday ? 2 : r.slot ? 0 : 1;

/** Display order only. Times count from wake, so a 12:30 AM habit comes last; ties keep their input order. */
export function orderHabitsForDisplay(
  items: ResolvedHabitPlacement[],
  wakeMin: number,
  held?: ReadonlySet<string>,
): ResolvedHabitPlacement[] {
  const sinceWake = (min: number) => (((min - wakeMin) % 1440) + 1440) % 1440;
  return items
    .map((item, index) => {
      const rank = rankOf(item, held);
      return { item, index, rank, at: rank === 0 ? sinceWake(item.slot!.startMin) : 0 };
    })
    .sort((a, b) => a.rank - b.rank || a.at - b.at || a.index - b.index)
    .map((x) => x.item);
}

/** Header count: only habits due today. */
export function countDueHabits(items: ResolvedHabitPlacement[]): { done: number; total: number } {
  const due = items.filter((r) => r.dueToday);
  return { done: due.filter((r) => r.completedToday).length, total: due.length };
}
