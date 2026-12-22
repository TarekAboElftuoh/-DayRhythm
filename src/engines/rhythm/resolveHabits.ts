/**
 * The Today list's view of today's habits. The grid (buildDayTimelineModel) is the single placement engine
 * and the list only reads it, so equal inputs give equal times. Not equal today: moves of non-Google events
 * live in dashboard state, which the app-level list does not see.
 * A habit whose period is full stays unplaced (and silent) with the grid's reason; it is never moved elsewhere.
 */
import type { DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { formatMinutes24h } from '../prayerEngine';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { getFreeWindowPeriodLabelAr } from './freeWindows';
import { getHabitAnchorWindow, resolveWeekdayFromIso, type ResolveHabitsForDayInput } from './habitAnchors';
import { habitPauseForPlan, habitPauseOrSkipReasonAr } from './habitPause';
import { isSkippedOnFasting, resolvePinnedSlots } from './habitPriority';
import { isHabitCadenceDue } from './habitSchedule';
import { buildDayTimelineModel } from './timelineBuilder';
import { mapMinutesToHabitAnchor } from './timelineHelpers';

export function resolveHabitsForDay(input: ResolveHabitsForDayInput): ResolvedHabitPlacement[] {
  const { habits, prayers, plan, occupiedBlocks, calendarEvents, todayIso, timeZone, sunSessions } = input;
  const activeHabits = habits.filter((h) => h.status === 'active');
  if (activeHabits.length === 0) return [];

  const profile = input.profile ?? DEFAULT_LIFE_PROFILE;
  const weekday = input.weekday ?? resolveWeekdayFromIso(todayIso) ?? undefined;
  const skipReasonAr = (habit: DynamicHabit): string | null => {
    if (!isHabitCadenceDue(habit, todayIso, weekday ?? null)) return 'غير مجدولة اليوم';
    const pauseOrSkip = habitPauseOrSkipReasonAr(habit, todayIso, habitPauseForPlan(profile.habitPause, plan, todayIso));
    if (pauseOrSkip) return pauseOrSkip;
    if (input.pausedHabitIds?.has(habit.id)) return 'مؤجلة أثناء السفر';
    return isSkippedOnFasting(habit, plan) ? 'مؤجلة في يوم الصيام' : null;
  };
  const due = activeHabits.filter((h) => !skipReasonAr(h));
  const model = buildDayTimelineModel({
    prayers, plan, profile, habits: due, blocks: occupiedBlocks, calendarEvents,
    dayTasks: input.dayTasks, todayIso, weekday, timeZone, sunSessions,
  });
  const pinned = resolvePinnedSlots({ ...input, habits: due, weekday, profile });

  // Relabel only when the start left the habit's own window (keeps wake/sleep/sun anchors).
  const movedAnchor = (habit: DynamicHabit, startMin: number) => {
    const own = getHabitAnchorWindow(habit.anchor, prayers, plan, profile, sunSessions);
    return own && startMin >= own.start && startMin <= own.end
      ? undefined
      : mapMinutesToHabitAnchor(startMin, prayers, plan);
  };

  return activeHabits.map((habit): ResolvedHabitPlacement => {
    const base = {
      habit,
      completedToday: Boolean(todayIso && habit.completedDates.includes(todayIso)),
      isFallbackSlot: false,
    };
    const skipped = skipReasonAr(habit);
    if (skipped) return { ...base, dueToday: false, skippedReasonAr: skipped, slot: null, isFlexibleUnplaced: false };

    const placed = model.placedBlocks.find((p) => p.kind === 'habit' && p.sourceId === habit.id);
    if (!placed) {
      const unplaced = model.unplacedBlocks.find((u) => u.kind === 'habit' && u.sourceId === habit.id);
      const skippedReasonAr = unplaced?.conflictReasonAr;
      return { ...base, dueToday: true, skippedReasonAr, slot: null, isFlexibleUnplaced: true };
    }
    const { startMin, endMin } = placed;
    const exact = pinned.get(habit.id);
    const isExactTime = exact && exact.tier !== 'linked' && !exact.blocked;
    return {
      ...base,
      dueToday: true,
      slot: { startMin, endMin, time24: formatMinutes24h(startMin), windowLabel: getFreeWindowPeriodLabelAr(startMin, prayers, plan) },
      isFlexibleUnplaced: false,
      labelAr: exact?.afterNapAr,
      activeAnchor: isExactTime ? habit.dailyOverrides?.[todayIso]?.anchor ?? movedAnchor(habit, startMin) : undefined,
    };
  });
}
