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
      durationMin: r.habit.reminderOnly ? 0 : Math.max(1, r.slot.endMin - r.slot.startMin),
      minDurationMin: r.habit.reminderOnly ? 0 : 5,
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

/** The minute the habit list shows today; habit alerts use it before the anchor-derived time. */
export function resolveHabitFallbackStartMin(
  resolved: ResolvedHabitPlacement[] | undefined,
  habitId: string
): number | null {
  const r = resolved?.find((x) => x.habit.id === habitId);
  return r?.slot ? r.slot.startMin : null;
}
