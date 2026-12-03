import type { ResolvedHabitPlacement, ScheduleBlock } from '../types/dayrhythm';
import { splitLeadingEmoji } from '../services/api/blockDisplay';

/** Today's active, uncompleted, placed habits as pseudo schedule blocks (Hero "القادم" + Capsule). */
export function habitPlacementsToBlocks(
  resolved: ResolvedHabitPlacement[] | undefined,
  todayIso: string
): ScheduleBlock[] {
  const out: ScheduleBlock[] = [];
  for (const r of resolved ?? []) {
    if (!r.dueToday || r.completedToday || !r.slot) continue;
    if (r.habit.status !== 'active' || r.habit.completedDates.includes(todayIso)) continue;
    const { emoji, cleanTitle } = splitLeadingEmoji(r.habit.title);
    out.push({
      id: `habit_${r.habit.id}`,
      emojiPair: emoji,
      categoryAr: cleanTitle || r.habit.title,
      categoryEn: cleanTitle || r.habit.title,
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
  // A drifting start would ring again every few minutes.
  return r?.slot && !r.isDrifting ? r.slot.startMin : null;
}
