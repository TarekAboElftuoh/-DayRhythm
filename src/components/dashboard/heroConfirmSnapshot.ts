import type { DynamicHabit, ScheduleBlock } from '../../types/dayrhythm';

type HeroBlock = Pick<ScheduleBlock, 'id' | 'emojiPair' | 'startMin' | 'durationMin' | 'isAllDay'>;
export type HeroConfirmSnapshot = Readonly<HeroBlock & { title: string; todayIso: string }>;

export function heroConfirmSnapshot(
  previous: HeroConfirmSnapshot | null,
  requestedId: string | null,
  block: (HeroBlock & Pick<ScheduleBlock, 'isAnchor'>) | null,
  title: string,
  todayIso: string,
): HeroConfirmSnapshot | null {
  if (!requestedId) return null;
  if (previous?.id === requestedId) return previous.todayIso === todayIso ? previous : null;
  if (!block || block.isAnchor || block.id !== requestedId) return null;

  const { id, emojiPair, startMin, durationMin, isAllDay } = block;
  return { id, emojiPair, startMin, durationMin, isAllDay, title, todayIso };
}

type Habit = Pick<DynamicHabit, 'id' | 'completedDates'>;
type Placement = { habit: Habit; completedToday: boolean };

// The habit API toggles. Check live completion in both sources before calling it.
export function pendingHeroHabit(
  id: string,
  todayIso: string,
  habits: readonly Habit[] | undefined,
  placements: readonly Placement[] | undefined,
): string | null {
  const habitId = id.slice('habit_'.length);
  const placement = placements?.find((item) => item.habit.id === habitId);
  const habit = habits ? habits.find((item) => item.id === habitId) : placement?.habit;
  if (!habit || habit.completedDates.includes(todayIso)) return null;
  if (placement?.completedToday || placement?.habit.completedDates.includes(todayIso)) return null;
  return habitId;
}
