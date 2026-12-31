import type {
  DailyRhythmPlan, DynamicHabit, GeoLocation, GoogleCalendarEventItem,
  LifeProfile, MedicationItem, PrayerTimeItem, SunlightSettings, TravelState,
} from '../../types/dayrhythm';
import type { SpecialFastDecisions } from '../../utils/specialFastDecisions';
import { calendarHardBlocks, calendarTailBlocks } from '../sunlight/calendarHardBlocks';
import { buildSunlightTimelineBlocks } from '../sunlight/sunlightTimelineBlocks';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../prayer/prayerWindows';
import { filterTravelPausedHabits, isTravelActiveOn } from '../schedule/travelPause';
import { calendarEventsToBlocks } from './calendarEventBlocks';
import { addDaysToIso, buildDayContext } from './dayContext';
import { isMedActiveOn } from './medDayContext';
import type { TaskRolloverMode } from '../../types/rhythm/dayTask';
import { gridTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn, type DayTaskLike } from './dayTaskTimeline';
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
  calendarEvents?: GoogleCalendarEventItem[];
  dayTasks?: DayTaskLike[];
  rolloverMode?: TaskRolloverMode;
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
    yesterdayEventBusy: [
      ...calendarHardBlocks(calendarEvents, addDaysToIso(tomorrowIso, -1), timeZone),
      ...calendarTailBlocks(calendarEvents, addDaysToIso(tomorrowIso, -1), timeZone),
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
    dayTasks: gridTasks(selectTimedDayTasksOn(input.dayTasks ?? [], tomorrowIso, input.rolloverMode, { prayers, profile, weekday })),
    untimedDayTasks: gridTasks(selectUntimedDayTasksOn(input.dayTasks ?? [], tomorrowIso, input.rolloverMode, { prayers, profile, weekday })),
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
