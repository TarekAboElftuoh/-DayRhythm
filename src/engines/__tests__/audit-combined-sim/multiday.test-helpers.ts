/** Lives one day with every system on: plan, blocks, habits, tasks, then what the PC rings and what the phone queues. */
import { vi } from 'vitest';
import type { CreativeActivityItem, ScheduleBlock, SunlightSettings, TravelState } from '../../../types/dayrhythm';
import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { checkHabitReminders, checkLiveBlockReminders, checkTaskReminders } from '../../../app/reminderCheckers/blockTaskHabitCheckers';
import { checkMedicationReminders, checkWaterReminders } from '../../../app/reminderCheckers/hydrationMedCheckers';
import { checkPrayerReminders, checkSolarReminders, checkWakeReminder } from '../../../app/reminderCheckers/prayerSolarCheckers';
import { checkCoreWakeReminder, checkNapReminder, checkSleepReminder, checkSuhoorReminder } from '../../../app/reminderCheckers/sleepSuhoorCheckers';
import type { ReminderCheckCtx, UseRemindersEffectParams } from '../../../app/reminderCheckers/types';
import { sanitizeTravelState } from '../../../app/sanitizers';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { ringableDayTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { computeCreativePlacements, creativeFreeSlots } from '../../rhythm/creativePlacements';
import { buildDayContext, eventBusyAround } from '../../rhythm/dayContext';
import { buildSunlightTimelineBlocks } from '../../sunlight/sunlightTimelineBlocks';
import { resolveHabitsForDay } from '../../rhythm/resolveHabits';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { buildLockedIntervalsAndBlocks } from '../../rhythm/timelineIntervals';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { liveDay } from './live.test-helpers';
import type { World } from './world.test-helpers';

export const noTravel: TravelState = sanitizeTravelState({});
const NO_SUN = { enabled: false } as BuildExactAlarmsInput['sunlightSettings'];

export interface Ring { key: string; minute: number }

/** A world with the extras switched on: sun, creative cards, cups already drunk, a trip. */
export interface FullWorld extends World {
  sun?: SunlightSettings;
  creative?: CreativeActivityItem[];
  cups?: boolean[];
  travel?: TravelState;
}

export function liveOneDay(w: FullWorld) {
  const { iso, location, timeZone, profile, events } = w;
  const day = liveDay({ iso, location, timeZone, profile, calendarEvents: events, sunSettings: w.sun });
  const { prayers, plan, weekday } = day;
  const anchors = { prayers, profile, weekday };
  const timed = selectTimedDayTasksOn(w.tasks, iso, 'tray', anchors);
  const untimed = selectUntimedDayTasksOn(w.tasks, iso, 'tray', anchors);
  const walls = buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday).collisionIntervals;
  const ringable = ringableDayTasks(timed, walls);
  const sunSessions = w.sun && buildDayContext({
    iso, location, timeZone, profile, sunSettings: w.sun, travelState: w.travel, ...eventBusyAround(events, iso, timeZone),
  }).sunSessions;
  const gate = { enabled: Boolean(w.sun?.enabled), deferredByTravel: false, quietDay: false };
  const base: ScheduleBlock[] = [...calendarEventsToBlocks(events, iso, timeZone), ...buildSunlightTimelineBlocks(sunSessions ?? [], gate, iso)];
  const shared = { sunSessions, habits: w.habits, prayers, plan, profile, dayTasks: timed, calendarEvents: events, todayIso: iso, weekday, timeZone };
  const resolvedHabits = resolveHabitsForDay({ ...shared, occupiedBlocks: base });
  const free = creativeFreeSlots({ prayers, plan, profile, occupiedBlocks: base, timed, habits: resolvedHabits });
  const creative = computeCreativePlacements(w.creative ?? [], free, iso, 0).flatMap(({ activity: a, suggestedSlot: s }) => (s ? [{
    id: `creative_${a.id}`, categoryAr: a.name, emojiPair: '🎨', startMin: s.startMin, durationMin: s.endMin - s.startMin, source: 'creative',
  } as ScheduleBlock] : []));
  const blocks = [...base, ...creative];
  const model = buildDayTimelineModel({ ...shared, blocks, medications: w.meds, untimedDayTasks: untimed });
  return { ...day, ctx: day, timed, untimed, walls, ringable, blocks, creative, sunSessions, resolvedHabits, model };
}
export type LivedDay = ReturnType<typeof liveOneDay>;

const alarmInput = (w: FullWorld, day: LivedDay): BuildExactAlarmsInput => ({
  activeTimeZone: w.timeZone, todayCairoIso: w.iso, lifeProfile: w.profile, dailyRhythmPlan: day.plan, quietMode: 'normal', quietUntilTs: null,
  adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0, lowEnergyActive: false, includePrayerAnchors: true, prayers: day.prayers,
  sunlightSettings: w.sun ?? NO_SUN, sunlightSessions: day.sunSessions ?? [], waterRemindersEnabled: true, targetCups: day.plan.activeTargetCups, travelState: w.travel ?? noTravel,
  hydrationToday: { slots: w.cups ?? [], cupsLogged: (w.cups ?? []).filter(Boolean).length } as unknown as BuildExactAlarmsInput['hydrationToday'],
  medications: w.meds, liveBlocks: day.blocks, dayTasks: day.ringable, habits: w.habits, resolvedHabits: day.resolvedHabits,
  ...buildAlarmHorizon({
    todayCairoIso: w.iso, location: w.location, activeTimeZone: w.timeZone, lifeProfile: w.profile, travelState: w.travel ?? noTravel, calendarEvents: w.events, sunlightSettings: w.sun,
    dailyRhythmPlan: day.plan, habits: w.habits, allDayTasks: w.tasks,
  }),
});

/** Minutes of the day an epoch falls on; the clock-change hour is counted on the wall. */
export const wallMinute = (at: number, iso: string, zone: string): number => {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, dateStyle: 'short', timeStyle: 'short', hour12: false }).format(at);
  const [date, time] = parts.split(', ');
  const [h, m] = time.split(':').map(Number);
  return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${iso}T00:00:00Z`)) / 60_000 + (h % 24) * 60 + m;
};

/** Everything the phone queues at 00:00, today's part and the days ahead. A 00:00 item itself is already due. */
export function phoneAlarms(w: FullWorld, day: LivedDay) {
  vi.useFakeTimers({ now: zonedMinuteToEpochMs(w.iso, 0, w.timeZone) });
  const alarms = buildExactAlarms(alarmInput(w, day));
  vi.useRealTimers();
  return alarms.map((a) => ({ ...a, key: a.occurrenceKey ?? a.id, minute: wallMinute(a.triggerAtMs, w.iso, w.timeZone) }));
}

/** Everything the PC checkers ring over the day, a quarter of an hour at a time. */
export function pcRings(w: FullWorld, day: LivedDay): Ring[] {
  const rings: Ring[] = [];
  let minute = 0;
  const params = {
    ...alarmInput(w, day), nowTickMin: 0, adhanLeadMinutes: w.profile.adhanLeadMinutes, sunWindowSessions: day.sunSessions ?? [], sunlightEnabled: Boolean(w.sun?.enabled),
    activeSanctuary: { type: 'none' }, firedReminderKeysRef: { current: new Set() }, acknowledgedBlockIdsRef: { current: new Set() },
    triggerTaskAlert: (_t: string, _c: string, opts?: { occurrenceKey?: string }) => { rings.push({ key: opts?.occurrenceKey ?? '?', minute }); return true; },
  } as unknown as UseRemindersEffectParams;
  for (let from = 0; from < 1440; from += 15) {
    const ctx: ReminderCheckCtx = {
      todayIso: w.iso, todayW: day.weekday,
      canFireScheduled: (_key, at) => { if (at < from || at >= from + 15) return false; minute = at; return true; },
    };
    vi.useFakeTimers({ now: zonedMinuteToEpochMs(w.iso, from, w.timeZone) });
    for (const check of [checkPrayerReminders, checkWaterReminders, checkMedicationReminders, checkLiveBlockReminders, checkTaskReminders,
      checkWakeReminder, checkSuhoorReminder, checkSleepReminder, checkNapReminder, checkCoreWakeReminder, checkHabitReminders, checkSolarReminders]) check(params, ctx);
    vi.useRealTimers();
  }
  return rings;
}
