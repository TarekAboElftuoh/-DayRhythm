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
  /** Outside the lead window: kept reachable behind a collapsed disclosure. */
  const later: DynamicHabit[] = [];
  const dates = [todayIso];
  for (const item of items) {
    const { habit } = item;
    // Keep the usual skip/pause explanation on a scheduled day.
    if (item.dueToday || isHabitCadenceDue(habit, todayIso, null)) {
      today.push(item);
      continue;
    }
    const limit = habitLeadDays(habit.upcomingLeadDays);
    let days = 1;
    for (; days <= limit; days++) {
      const date = dates[days] ??= addDaysIso(todayIso, days);
      if (isHabitCadenceDue(habit, date, null)) {
        upcoming.push({ habit, days });
        break;
      }
    }
    if (days > limit) later.push(habit);
  }
  return { today, upcoming: upcoming.sort((a, b) => a.days - b.days), later };
}
