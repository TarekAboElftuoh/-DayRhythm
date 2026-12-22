import type { DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { addDaysIso } from '../schedule/travelPause';
import { habitLeadDays } from './habitLeadDays';
import { isHabitCadenceDue } from './habitSchedule';

export interface UpcomingHabit {
  habit: DynamicHabit;
  days: number;
}

export function groupHabitsForDisplay(items: ResolvedHabitPlacement[], todayIso: string) {
  const today: ResolvedHabitPlacement[] = [];
  const upcoming: UpcomingHabit[] = [];
  const dates = [todayIso];
  for (const item of items) {
    const { habit } = item;
    // Keep the usual skip/pause explanation on a scheduled day.
    if (item.dueToday || isHabitCadenceDue(habit, todayIso, null)) {
      today.push(item);
      continue;
    }
    const limit = habitLeadDays(habit.upcomingLeadDays);
    for (let days = 1; days <= limit; days++) {
      const date = dates[days] ??= addDaysIso(todayIso, days);
      if (isHabitCadenceDue(habit, date, null)) {
        upcoming.push({ habit, days });
        break;
      }
    }
  }
  return { today, upcoming: upcoming.sort((a, b) => a.days - b.days) };
}
