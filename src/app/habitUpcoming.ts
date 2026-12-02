import type { ResolvedHabitPlacement, ScheduleBlock } from '../types/dayrhythm';

/** Today's active, uncompleted, placed habits as pseudo schedule blocks (Hero "القادم" + Capsule). */
export function habitPlacementsToBlocks(
  resolved: ResolvedHabitPlacement[] | undefined,
  todayIso: string
): ScheduleBlock[] {
  const out: ScheduleBlock[] = [];
  for (const r of resolved ?? []) {
    if (!r.dueToday || r.completedToday || !r.slot) continue;
    if (r.habit.status !== 'active' || r.habit.completedDates.includes(todayIso)) continue;
    out.push({
      id: `habit_${r.habit.id}`,
      emojiPair: '🔁',
      categoryAr: r.habit.title,
      categoryEn: r.habit.title,
      startMin: r.slot.startMin,
      durationMin: Math.max(1, r.slot.endMin - r.slot.startMin),
      minDurationMin: 5,
      isAnchor: false,
      travelGroup: 'B_WORK',
      canShiftEvening: false,
      completed: false,
      deleted: false,
      dateIso: todayIso,
    });
  }
  return out;
}

/** Start minute used for habit alerts: anchor-derived time, else the resolved slot (any-free-slot). */
export function resolveHabitFallbackStartMin(
  resolved: ResolvedHabitPlacement[] | undefined,
  habitId: string
): number | null {
  const r = resolved?.find((x) => x.habit.id === habitId);
  return r?.slot ? r.slot.startMin : null;
}
