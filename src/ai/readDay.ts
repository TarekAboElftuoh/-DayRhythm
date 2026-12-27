import { loadRolloverMode } from '../utils/rolloverMode';
import { selectTimedDayTasksOn } from '../engines/rhythm/dayTaskTimeline';
import {
  DEFAULT_TZ, calculateEgyptianPrayerTimes, computeEventRangeInTimeZone, formatMinutes24h, getDateIsoInTimeZone,
  getSpecialFastDay,
} from '../engines/prayerEngine';
import { addDaysIso, withRealDateKeys } from '../engines/hydration/hydrationDays';
import { computeDailyRhythmPlan, resolveHabitsForDay, resolveMedicationDosesForDay } from '../engines/lifeRhythmEngine';
import { buildMedDayContext, doseEntriesOn, doseKeyOf, isMedActiveOn } from '../engines/rhythm/medDayContext';
import { isTravelActiveOn, pausedHabitIdsOn } from '../engines/schedule/travelPause';
import { loadCachedWeather } from '../engines/weatherEngine';
import { sleepContextFor } from '../engines/rhythm/sleepContext';
import { computeSunlightSessionsWithCloud } from '../app/sunlightHelpers';
import { loadSpecialFastDecisions } from '../utils/specialFastDecisions';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import type { ChatRequestPayload } from '../services/gemini/config';
import { currentWater } from './localReadState';
import { fenceUntrusted, stripFenceTags } from './untrustedText';

export function dateOf(value: unknown): Date | undefined {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T12:00:00Z`);
  if (Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value) return date;
}

export function getReadDate(payload: ChatRequestPayload, now: Date) {
  const day = payload.localReadState?.day;
  const timeZone = day?.timeZone ?? payload.settingsSnapshot?.lifeProfile?.currentTimeZone ?? DEFAULT_TZ;
  return { timeZone, todayIso: day?.dateIso ?? getDateIsoInTimeZone(timeZone, now) };
}

export function getWaterHistory(payload: ChatRequestPayload, todayIso: string) {
  const history = payload.localReadState?.day?.hydrationHistory ?? [];
  return withRealDateKeys(history, todayIso).map(({ dateKey, cupsLogged, targetCups }) => ({
    dateIso: dateKey, cupsDrunk: cupsLogged, targetCups,
  }));
}

function eventsOn(payload: ChatRequestPayload, dateIso: string, timeZone: string) {
  const events = payload.localReadState?.calendarEvents ?? payload.calendarEvents ?? [];
  return events.filter((event) => {
    const { start, end } = event;
    if (!start) return false;
    if (dateOf(start)) return start <= dateIso && (end && end > start ? dateIso < end : dateIso === start);
    const startMs = Date.parse(start);
    const endMs = Date.parse(end ?? '');
    if (!Number.isFinite(startMs)) return false;
    const firstDate = getDateIsoInTimeZone(timeZone, new Date(startMs));
    const lastDate = endMs > startMs ? getDateIsoInTimeZone(timeZone, new Date(endMs - 1)) : firstDate;
    return firstDate <= dateIso && dateIso <= lastDate;
  }).map(({ id, summary, start, end, location, description }) => ({
    id, title: stripFenceTags(summary ?? ''), start, end, allDay: Boolean(dateOf(start)),
    location: fenceUntrusted('event_location', location, 120),
    description: fenceUntrusted('event_description', description, 500),
  }));
}

export function getDay(payload: ChatRequestPayload, dateIso: string, date: Date, now: Date) {
  const { timeZone, todayIso } = getReadDate(payload, now);
  const local = payload.localReadState;
  const today = dateIso === todayIso;
  const day = local?.day;
  const events = eventsOn(payload, dateIso, timeZone);
  const profile = payload.settingsSnapshot?.lifeProfile;
  const waterLog = getWaterHistory(payload, todayIso).find((entry) => entry.dateIso === dateIso);
  if (!profile) return { dateIso, events, prayers: null, sunSessions: null, habits: null, water: waterLog ?? null, meds: null };

  const location = day?.location ?? {
    id: 'active', nameAr: profile.currentCityName, nameEn: profile.currentCityName, lat: profile.currentLat,
    lng: profile.currentLng, tzOffsetHours: 2, timeZone,
  };
  const travel = payload.settingsSnapshot?.travelState;
  const dateAtNoon = new Date(computeEventRangeInTimeZone(dateIso, '12:00', 1, timeZone).startDateTime);
  const prayers = (today && day?.prayers) || calculateEgyptianPrayerTimes(location, dateAtNoon, profile.adhanLeadMinutes);
  const weekday = date.getUTCDay();
  const calendarEvents = local?.calendarEvents;
  const sleep = sleepContextFor({ location, todayIso: dateIso, timeZone, adhanLeadMinutes: profile.adhanLeadMinutes, calendarEvents, travelState: travel });
  const weather = today && day ? day.weather : loadCachedWeather(dateIso, location.lat.toFixed(2), location.lng.toFixed(2));
  const decisions = loadSpecialFastDecisions();
  const plan = (today && day?.plan) || computeDailyRhythmPlan(profile, prayers, {
    ...sleep,
    timeZone,
    todayIso: dateIso,
    todayWeekday: weekday,
    tomorrowWeekday: (weekday + 1) % 7,
    fastingOverride: decisions[dateIso] ?? (today ? payload.settingsSnapshot?.fastingOverride : 'auto'),
    specialFastTodayAr: decisions[dateIso] === 'fasting' ? getSpecialFastDay(dateIso, timeZone)?.nameAr : undefined,
    specialFastTomorrowAr: decisions[sleep.tomorrowIso] === 'fasting' ? getSpecialFastDay(sleep.tomorrowIso, timeZone)?.nameAr : undefined,
    heatBonusMl: weather?.hourly?.length ? weather.heatBonusMl : undefined,
  });
  const sunlightSettings = day?.sunlightSettings ?? DEFAULT_SUNLIGHT_SETTINGS;
  const pauseSunlight = isTravelActiveOn(travel, dateIso) && travel?.deferredCategories?.includes('sunlight');
  const sunSessions = (today && day?.sunSessions) || computeSunlightSessionsWithCloud(
    prayers, weather?.hourly?.length ? weather : null, { ...sunlightSettings, enabled: sunlightSettings.enabled && !pauseSunlight }, 0,
    { dateKey: '', offsets: { morning: 0, noon: 0, evening: 0 } }, dateIso, sleep.extraBusy, [], location.lat,
  );
  const blocks = (day?.blocks ?? []).filter((block) =>
    !block.deleted && block.source !== 'prayer' && (block.dateIso ? block.dateIso === dateIso : today));
  const eventIds = new Set(events.map((event) => event.id));
  const localEvents = blocks.filter((block) => !block.googleEventId || !eventIds.has(block.googleEventId)).map((block) => ({
    id: block.id, title: stripFenceTags(block.categoryEn || block.categoryAr), start: block.startIso ?? formatMinutes24h(block.startMin),
    end: block.endIso ?? formatMinutes24h(block.startMin + block.durationMin), allDay: Boolean(block.isAllDay),
  }));
  const rolloverMode = loadRolloverMode();
  const placements = (today && local?.resolvedHabits) || (local && resolveHabitsForDay({
    habits: local?.habits ?? [],
    pausedHabitIds: pausedHabitIdsOn(travel, dateIso), prayers, plan, profile, occupiedBlocks: blocks,
    dayTasks: selectTimedDayTasksOn(local.dayTasks, dateIso, rolloverMode),
    calendarEvents, todayIso: dateIso, weekday, timeZone, sunSessions,
  }));
  const medsContext = buildMedDayContext({ dateIso, prayers, plan, profile });
  const meds = local?.medications
    .filter((med) => isMedActiveOn(med, dateIso, travel))
    .map((med) => {
      const { doses, skippedCount } = resolveMedicationDosesForDay(med, medsContext);
      const taken = doseEntriesOn(med, dateIso).map(doseKeyOf);
      return {
        id: med.id, name: med.name, taken, skippedCount,
        doses: doses.map((dose) => ({ at: dose.effectiveTime24, taken: taken.includes(dose.originalTime24) })),
      };
    }) ?? null;
  return {
    dateIso, timeZone, events: [...events, ...localEvents],
    tasks: (local?.dayTasks ?? [])
      .filter((t) => t.scheduledDate === dateIso)
      .map((t) => ({
        id: t.id, title: t.title, durationMin: t.durationMin,
        at: t.rolledOver && rolloverMode !== 'keep_time' ? undefined : t.scheduledTime,
        completed: t.completed, listId: t.listId, priority: t.priority,
      })),
    prayers: Object.fromEntries(prayers.map((prayer) => [prayer.id, formatMinutes24h(prayer.adhanMinutes)])),
    sunSessions: sunSessions.map((session) => ({
      id: session.id, start: formatMinutes24h(session.startMinutes), end: formatMinutes24h(session.endMinutes),
      enabled: session.enabled, cloudBlocked: session.isCloudBlocked,
    })),
    habits: placements ? placements.filter((entry) => entry.dueToday || entry.completedToday).map((entry) => ({
      id: entry.habit.id, title: entry.habit.title, at: entry.slot?.time24 ?? null,
      completed: entry.completedToday, reason: entry.skippedReasonAr,
    })) : (payload.habits ?? [])
      .filter((habit) => habit.status === 'active' && (!habit.daysOfWeek?.length || habit.daysOfWeek.includes(weekday)))
      .map((habit) => ({ id: habit.id, title: habit.title, at: today ? habit.resolvedTimeLabel ?? null : null,
        completed: today ? Boolean(habit.completedToday) : null })),
    water: today && day ? currentWater(day, now) : { cupsDrunk: waterLog?.cupsDrunk ?? null, targetCups: waterLog?.targetCups ?? plan.activeTargetCups },
    meds: meds ?? (payload.medications ?? [])
      .filter((med) => (!med.daysOfWeek?.length || med.daysOfWeek.includes(weekday))
        && (!med.courseEndDate || dateIso <= med.courseEndDate))
      .map((med) => ({ id: med.id, name: med.name, taken: today ? Boolean(med.takenToday) : Boolean(med.takenDates?.includes(dateIso)),
        takenDoses: today ? med.takenDosesToday : undefined })),
  };
}
