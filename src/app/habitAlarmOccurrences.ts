import type { DailyRhythmPlan, DynamicHabit, HabitSunSessions, LifeProfile, PrayerTimeItem, ResolvedHabitPlacement, TravelState } from '../types/dayrhythm';
import { addDaysToIso, buildDayContext, profileLocationOf } from '../engines/rhythm/dayContext';
import { filterTravelPausedHabits, resolveLocationOn } from '../engines/schedule/travelPause';
import { isHabitPausedOrSkippedOn } from '../engines/rhythm/habitPause';
import { isSkippedOnFasting, resolvePinnedSlots } from '../engines/rhythm/habitPriority';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../engines/rhythm/habitSchedule';
import { currentHabitYearEnv } from '../engines/rhythm/habitYearCheck';
import { absoluteBedtime, civilMinute } from '../engines/rhythm/sleepHabitWindow';
import { resolveHabitFallbackStartMin } from './habitUpcoming';

interface Day {
  todayIso: string;
  weekday: number;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  sunSessions?: HabitSunSessions;
}
interface Input extends Day {
  profile: LifeProfile;
  habits: DynamicHabit[];
  travelState: TravelState;
  resolved?: ResolvedHabitPlacement[];
}

const nights = new Map<string, { day: Day; profile: LifeProfile }>();

/** Keep the evening's live plan through midnight. Reconstruct it on a cold start. */
function previousNight(input: Input): Day | undefined {
  const iso = addDaysToIso(input.todayIso, -1);
  const previous = nights.get(iso);
  if (previous?.profile === input.profile) return absoluteBedtime(previous.day.plan) >= 1440 ? previous.day : undefined;
  if ((input.plan.previousBedtimeAbsMin ?? 0) < 1440) return;
  const env = currentHabitYearEnv();
  const location = resolveLocationOn(input.travelState, profileLocationOf(input.profile), iso);
  const day = buildDayContext({
    iso, location, timeZone: location.timeZone || input.profile.currentTimeZone, profile: input.profile,
    travelState: input.travelState, sunSettings: env?.sunSettings, specialFastDecisions: env?.specialFastDecisions,
  });
  return { ...day, todayIso: iso, plan: { ...day.plan, bedtimeAbsMin: input.plan.previousBedtimeAbsMin,
    tomorrowPrayers: input.prayers, wakeMin: input.plan.dayStartMin, isFastingTomorrow: input.plan.isFastingToday } };
}

/** Cadence belongs to the evening. Delivery, deduplication and wall minutes belong to the actual start date. */
export function habitAlarmOccurrences(input: Input) {
  const hasSleep = input.habits.some((h) => h.magnet?.period === 'sleep' || h.magnet?.untilPeriod === 'sleep');
  const previous = hasSleep ? previousNight(input) : undefined;
  if (hasSleep) {
    nights.set(input.todayIso, { day: input, profile: input.profile });
    for (const iso of nights.keys()) if (iso !== input.todayIso && iso !== addDaysToIso(input.todayIso, -1)) nights.delete(iso);
  }
  return (previous ? [previous, input] : [input]).flatMap((day) => {
    const carry = day.todayIso !== input.todayIso;
    const habits = filterTravelPausedHabits(input.habits, input.travelState, day.todayIso);
    const pinned = resolvePinnedSlots({ ...day, profile: input.profile, habits });
    return habits.flatMap((habit) => {
      const slot = pinned.get(habit.id);
      if (carry && slot?.occurrenceIso !== input.todayIso) return [];
      if (slot?.blocked || habit.status !== 'active' || habit.completedDates.includes(day.todayIso)) return [];
      if (isSkippedOnFasting(habit, day.plan) || !isHabitCadenceDue(habit, day.todayIso, day.weekday)) return [];
      if (isHabitPausedOrSkippedOn(habit, day.todayIso, input.profile.habitPause)) return [];
      const listed = carry ? undefined : input.resolved;
      const placement = listed?.find((r) => r.habit.id === habit.id);
      if (placement?.dueToday && !placement.slot) return [];
      const start = slot?.startMin ?? resolveHabitFallbackStartMin(listed, habit.id)
        ?? resolveHabitAlarmMin(habit, day.todayIso, day.prayers, day.plan, input.profile, day.sunSessions, pinned);
      if (start === null) return [];
      const { occurrenceIso, minute } = civilMinute(day.todayIso, start);
      if (isHabitPausedOrSkippedOn(habit, occurrenceIso, input.profile.habitPause)) return [];
      const ledgerId = occurrenceIso === day.todayIso ? habit.id : habit.id + '@' + day.todayIso;
      return [{ habit, slot, startMin: minute, occurrenceIso, ledgerId, fromToday: carry ? minute : start }];
    });
  });
}
