import type {
  DailyRhythmPlan, DynamicHabit, GeoLocation, GoogleCalendarEventItem, GoogleTaskItem,
  LifeProfile, MedicationItem, PrayerTimeItem, SunlightSettings, TravelState,
} from '../../types/dayrhythm';
import type { SpecialFastDecisions } from '../../utils/specialFastDecisions';
import { calendarHardBlocks, calendarTailBlocks } from '../sunlight/calendarHardBlocks';
import { buildSunlightTimelineBlocks } from '../sunlight/sunlightTimelineBlocks';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../prayer/prayerWindows';
import { filterTravelPausedHabits, isTravelActiveOn } from '../schedule/travelPause';
import { calendarEventsToBlocks } from './calendarEventBlocks';
import { buildDayContext } from './dayContext';
import { isMedActiveOn } from './medDayContext';
import { selectTimedDayTasksToday, type DayTaskLike } from './dayTaskTimeline';
import { applyLocalMoves, type LocalMoves } from './localMoves';
import { buildDayTimelineModel } from './timelineBuilder';
import type { DayTimelineModel } from './timelineTypes';

export interface BuildTomorrowTimelineInput {
  tomorrowIso: string;
  location: GeoLocation;
  timeZone: string;
  profile: LifeProfile;
  habits?: DynamicHabit[];
  medications?: MedicationItem[];
  googleTasks?: GoogleTaskItem[];
  calendarEvents?: GoogleCalendarEventItem[];
  dayTasks?: DayTaskLike[];
  specialFastDecisions?: SpecialFastDecisions;
  /** Tomorrow's sun sessions are computed here; today's (weather, snooze) never carry over. */
  sunSettings?: SunlightSettings;
  /** Paused items drop out only while the trip still covers tomorrow. */
  travelState?: TravelState;
  /** In-memory moves of events that are not written to Google. */
  localMoves?: LocalMoves;
}

export interface TomorrowTimeline {
  weekday: number;
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  model: DayTimelineModel;
}

/** Tomorrow's full day model: its own date, weekday, prayers and plan. Nothing of today's leaks in. */
export function buildTomorrowTimeline(input: BuildTomorrowTimelineInput): TomorrowTimeline {
  const { tomorrowIso, location, timeZone, profile } = input;
  const eventsPaused = isTravelActiveOn(input.travelState, tomorrowIso) && Boolean(input.travelState?.deferredCategories?.includes('calendar'));
  const calendarEvents = eventsPaused ? [] : input.calendarEvents ?? [];
  const { weekday, prayers, plan, paused, sunSessions } = buildDayContext({
    iso: tomorrowIso, location, timeZone, profile,
    specialFastDecisions: input.specialFastDecisions,
    sunSettings: input.sunSettings,
    travelState: input.travelState,
    eventBusy: [
      ...calendarHardBlocks(calendarEvents, tomorrowIso, timeZone),
      ...calendarTailBlocks(calendarEvents, tomorrowIso, timeZone),
    ],
  });
  const away = isTravelActiveOn(input.travelState, tomorrowIso) ? input.travelState : undefined;

  const dayPlan = paused.has('water') ? { ...plan, hydrationSlots: [] } : plan;
  // Prayer events survive a paused calendar, same as today's view.
  const blocks = calendarEventsToBlocks(input.calendarEvents ?? [], tomorrowIso, timeZone)
    .filter((b) => !paused.has('calendar') || b.emojiPair.includes('🕌'));
  // No cloud forecast for tomorrow: the planned times are shown.
  const sunBlocks = buildSunlightTimelineBlocks(sunSessions ?? [], {
    enabled: Boolean(input.sunSettings?.enabled),
    deferredByTravel: paused.has('sunlight'),
    quietDay: profile.lowEnergyDateKey === tomorrowIso,
  }, tomorrowIso);
  const model = buildDayTimelineModel({
    prayers,
    plan: dayPlan,
    profile,
    habits: filterTravelPausedHabits(input.habits ?? [], input.travelState, tomorrowIso),
    medications: (input.medications ?? []).filter((m) => isMedActiveOn(m, tomorrowIso, input.travelState)),
    blocks: applyLocalMoves([...blocks, ...sunBlocks], tomorrowIso, input.localMoves, plan.bedtimeMin),
    // Dated for tomorrow only: an undated task with a time tag would otherwise show on every day.
    googleTasks: (paused.has('tasks') ? [] : input.googleTasks ?? []).filter((t) => t.due?.slice(0, 10) === tomorrowIso),
    dayTasks: selectTimedDayTasksToday(input.dayTasks ?? [], tomorrowIso),
    calendarEvents,
    todayIso: tomorrowIso,
    weekday,
    timeZone,
    sunSessions,
  });

  // The window engine already applies the Jumu'ah duration; name the block to match.
  const dhuhr = weekday === FRIDAY_WEEKDAY ? model.lockedBlocks.find((b) => b.id === 'locked_prayer_dhuhr') : undefined;
  if (dhuhr) dhuhr.titleAr = dhuhr.titleAr.replace('الظهر', 'الجمعة');

  return { weekday, prayers, plan: dayPlan, model };
}
