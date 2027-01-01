/** Tomorrow's events, tasks and habits for the phone's queue, as the app will build them after midnight (owner's choice). */
import type { DynamicHabit, GoogleCalendarEventItem, HabitSunSessions, LifeProfile, TravelState } from '../../types/dayrhythm';
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { calendarEventsToBlocks } from '../../engines/rhythm/calendarEventBlocks';
import { ringableDayTasks, selectTimedDayTasksOn, type DayTaskLike } from '../../engines/rhythm/dayTaskTimeline';
import { applyLocalMoves, type LocalMoves } from '../../engines/rhythm/localMoves';
import { resolveHabitsForDay } from '../../engines/rhythm/resolveHabits';
import { buildLockedIntervalsAndBlocks } from '../../engines/rhythm/timelineIntervals';
import { pausedHabitIdsOn } from '../../engines/schedule/travelPause';
import { buildCalendarAndTaskAlarms, buildHabitAlarms } from './calendarHabitAlarms';
import { sleepSilenceFor } from './sleepSilence';
import type { AlarmBuildCtx, AlarmDayItems, BuildExactAlarmsInput, ExactAlarmEntry, TomorrowAlarmDay } from './types';

export interface TomorrowItemsInput {
  lifeProfile: LifeProfile;
  travelState: TravelState;
  activeTimeZone: string;
  calendarEvents?: GoogleCalendarEventItem[];
  /** Signed out of Google: the day shows no events, so none ring. */
  needsAuth?: boolean;
  habits?: readonly DynamicHabit[];
  allDayTasks?: readonly DayTaskLike[];
  rolloverMode?: TaskRolloverMode;
  localMoves?: Omit<LocalMoves, 'unplaced'>;
}

export function eventBlocksOn(p: TomorrowItemsInput, iso: string, timeZone: string, bedtimeMin: number) {
  const events = p.needsAuth ? [] : p.calendarEvents ?? [];
  // The rest of an event that began the evening before has already rung.
  const blocks = calendarEventsToBlocks(events, iso, timeZone).filter((b) => !b.isMidnightTail);
  return applyLocalMoves(blocks, iso, p.localMoves && { ...p.localMoves, unplaced: {} }, bedtimeMin);
}

export function buildTomorrowItems(p: TomorrowItemsInput, day: TomorrowAlarmDay, sunSessions?: HabitSunSessions): AlarmDayItems {
  const { iso, prayers, plan } = day;
  const profile = p.lifeProfile;
  const timeZone = day.timeZone ?? p.activeTimeZone;
  const weekday = weekdayOfIso(iso) ?? 0;
  const blocks = eventBlocksOn(p, iso, timeZone, plan.bedtimeMin);
  const timed = selectTimedDayTasksOn([...(p.allDayTasks ?? [])], iso, p.rolloverMode, { prayers, profile, weekday });
  return {
    blocks, sunSessions,
    dayTasks: ringableDayTasks(timed, buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday).collisionIntervals),
    resolvedHabits: resolveHabitsForDay({
      habits: [...(p.habits ?? [])], pausedHabitIds: pausedHabitIdsOn(p.travelState, iso), prayers, plan, profile, occupiedBlocks: blocks,
      dayTasks: timed, calendarEvents: p.needsAuth ? [] : p.calendarEvents, todayIso: iso, weekday, timeZone, sunSessions,
    }),
  };
}

/**
 * Same ids and occurrence keys as tomorrow's own build, which replaces them. An event keeps its real moment; Android
 * moves tasks and habits with the phone's zone, so like doses they stay on the active clock.
 */
export function buildTomorrowItemAlarms(
  next: BuildExactAlarmsInput, day: TomorrowAlarmDay, eventCtx: AlarmBuildCtx, wallCtx: AlarmBuildCtx,
): ExactAlarmEntry[] {
  const { items } = day;
  if (!items) return [];
  const isSilencedAt = sleepSilenceFor(day.plan, next.sanctuaryOverrideUntilMs);
  const wall = { ...wallCtx, isSilencedAt, todayW: weekdayOfIso(day.iso) ?? wallCtx.todayW };
  const on = { ...next, resolvedHabits: items.resolvedHabits, sunlightSessions: (items.sunSessions ?? []) as BuildExactAlarmsInput['sunlightSessions'] };
  return [
    ...buildCalendarAndTaskAlarms({ ...on, liveBlocks: items.blocks, dayTasks: [] }, { ...eventCtx, isSilencedAt }).alarms,
    ...buildCalendarAndTaskAlarms({ ...on, liveBlocks: [], dayTasks: items.dayTasks }, wall).alarms,
    ...buildHabitAlarms(on, wall, true).alarms,
  ];
}
