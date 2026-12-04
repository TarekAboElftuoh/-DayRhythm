import type {
  DailyRhythmPlan, DynamicHabit, GeoLocation, GoogleCalendarEventItem, GoogleTaskItem,
  LifeProfile, MedicationItem, PrayerTimeItem, SunlightSettings, TravelState,
} from '../../types/dayrhythm';
import type { SpecialFastDecisions } from '../../utils/specialFastDecisions';
import { calculateEgyptianPrayerTimes, getSpecialFastDay } from '../prayerEngine';
import { computeDailySunlightSessions } from '../sunlightEngine';
import { calendarHardBlocks } from '../sunlight/calendarHardBlocks';
import { buildSunlightHardBlocks, recoverySleepBlocks } from '../sunlight/hardBlockShift';
import { buildSunlightTimelineBlocks } from '../sunlight/sunlightTimelineBlocks';
import { FRIDAY_WEEKDAY, weekdayOfIso } from '../prayer/prayerWindows';
import { filterTravelPausedHabits, isTravelActiveOn } from '../schedule/travelPause';
import { calendarEventsToBlocks } from './calendarEventBlocks';
import { computeDailyRhythmPlan } from './dailyPlan';
import { sunGateFrom } from './sleepSolver/buildDayAnchors';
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

const addDayIso = (iso: string): string =>
  new Date(new Date(`${iso}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10);

/** Tomorrow's full day model: its own date, weekday, prayers and plan. Nothing of today's leaks in. */
export function buildTomorrowTimeline(input: BuildTomorrowTimelineInput): TomorrowTimeline {
  const { tomorrowIso, location, timeZone, profile } = input;
  const decisions = input.specialFastDecisions ?? {};
  const dayAfterIso = addDayIso(tomorrowIso);
  const weekday = weekdayOfIso(tomorrowIso) ?? 0;

  // Ramadan is automatic; other special fasts count only after the user said "yes" for that date.
  const specialFastAr = (iso: string): string | null => {
    const d = getSpecialFastDay(iso, timeZone);
    return d && (d.id === 'ramadan' || decisions[iso] === 'fasting') ? d.nameAr : null;
  };

  const prayersOn = (days: number) => calculateEgyptianPrayerTimes(
    location, new Date(Date.parse(`${tomorrowIso}T12:00:00Z`) + days * 86_400_000), profile.adhanLeadMinutes
  );
  const prayers = prayersOn(0);
  const away = isTravelActiveOn(input.travelState, tomorrowIso) ? input.travelState : undefined;
  const paused = new Set(away?.deferredCategories ?? []);
  const calendarEvents = paused.has('calendar') ? [] : input.calendarEvents ?? [];
  const eventBusy = calendarHardBlocks(calendarEvents, tomorrowIso, timeZone);
  const plan = computeDailyRhythmPlan(profile, prayers, {
    todayWeekday: weekday,
    tomorrowWeekday: weekdayOfIso(dayAfterIso) ?? (weekday + 1) % 7,
    todayIso: tomorrowIso,
    tomorrowIso: dayAfterIso,
    timeZone,
    // Today's manual fasting toggle never carries over to tomorrow.
    fastingOverride: decisions[tomorrowIso] === 'normal' ? 'normal' : 'auto',
    specialFastTodayAr: specialFastAr(tomorrowIso),
    specialFastTomorrowAr: specialFastAr(dayAfterIso),
    yesterdayPrayers: prayersOn(-1),
    tomorrowPrayers: prayersOn(1),
    extraBusy: eventBusy,
    sunGate: paused.has('sunlight') ? undefined : sunGateFrom(input.sunSettings),
  });

  const dayPlan = paused.has('water') ? { ...plan, hydrationSlots: [] } : plan;
  // Prayer events survive a paused calendar, same as today's view.
  const blocks = calendarEventsToBlocks(input.calendarEvents ?? [], tomorrowIso, timeZone)
    .filter((b) => !paused.has('calendar') || b.emojiPair.includes('🕌'));
  const sleep: [number, number] | null = plan.bedtimeMin === plan.wakeMin ? null : [plan.bedtimeMin, plan.wakeMin];
  const sunSessions = input.sunSettings && computeDailySunlightSessions(prayers, null, input.sunSettings, 0,
    buildSunlightHardBlocks(prayers, profile, weekday, sleep, [...eventBusy, ...recoverySleepBlocks(plan)]), tomorrowIso);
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
