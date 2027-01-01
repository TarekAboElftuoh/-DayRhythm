import type { DailyRhythmPlan, GeoLocation, PrayerTimeItem, SunlightSettings } from '../../types/dayrhythm';
import { ishaAlarmAfterMidnight } from '../../engines/prayer/prayerWindows';
import { buildDayContext, eventBusyAround, prayersForDay, profileLocationOf } from '../../engines/rhythm/dayContext';
import { buildMedDayContext } from '../../engines/rhythm/medDayContext';
import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import { isTravelActiveOn } from '../../engines/schedule/travelPause';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import { buildCalendarAndTaskAlarms } from './calendarHabitAlarms';
import { buildMedAlarms, buildWaterAlarms } from './medWaterAlarms';
import { buildTomorrowItemAlarms, buildTomorrowItems, eventBlocksOn, type TomorrowItemsInput } from './tomorrowItems';
import { addDaysIso, buildPrayerAndSolarAlarms, buildWakeAndSuhoorAlarms } from './prayerSunAlarms';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry, TomorrowAlarmDay } from './types';

/** Tomorrow's own date, prayers and plan (fasting included), same model as the Tomorrow card. */
type AlarmDayInput = TomorrowItemsInput & {
  todayCairoIso: string;
  location: GeoLocation;
  /** The live plan: it knows tonight's events, so tomorrow's wake-up is taken from it. */
  dailyRhythmPlan?: DailyRhythmPlan;
  /** Events and sun sessions move the rest of the coming days. */
  sunlightSettings?: SunlightSettings;
};

function buildAlarmDay(p: AlarmDayInput, iso: string, decisions: ReturnType<typeof loadSpecialFastDecisions>, heatBonusMl = 0) {
  // From the return date on the user is home: that day's prayers and clock are the home ones.
  const home = p.travelState.active && !isTravelActiveOn(p.travelState, iso) ? profileLocationOf(p.lifeProfile) : null;
  const timeZone = home?.timeZone ?? p.activeTimeZone;
  const calendarPaused = isTravelActiveOn(p.travelState, iso) && p.travelState.deferredCategories?.includes('calendar');
  const { prayers, plan, sunSessions } = buildDayContext({
    iso,
    location: home ?? p.location,
    timeZone,
    profile: p.lifeProfile,
    travelState: p.travelState,
    specialFastDecisions: decisions,
    sunSettings: p.sunlightSettings?.sessions ? p.sunlightSettings : undefined,
    ...(heatBonusMl > 0 ? { heatBonusMl } : {}),
    ...eventBusyAround(calendarPaused ? [] : p.calendarEvents ?? [], iso, timeZone),
  });
  const day: TomorrowAlarmDay = { iso, prayers, plan, timeZone };
  const back = p.travelState.returnDate;
  if (home && back) {
    // The last night is lived in the trip city: home takes over at midnight there (owner's choice).
    day.notBeforeMs = zonedMinuteToEpochMs(back, 0, p.activeTimeZone);
    if (iso === back) {
      const eve = addDaysIso(iso, -1);
      day.homeEve = {
        iso: eve, prayers: prayersForDay(home, eve, timeZone, p.lifeProfile.adhanLeadMinutes),
        blocks: eventBlocksOn(p, eve, timeZone, plan.bedtimeMin),
      };
    }
  }
  return { day, sunSessions };
}

export function buildTomorrowAlarmDay(p: AlarmDayInput): TomorrowAlarmDay {
  return buildAlarmDay(p, addDaysIso(p.todayCairoIso, 1), loadSpecialFastDecisions(), p.dailyRhythmPlan?.heatBonusMl ?? 0).day;
}

/** Seven future local dates. A later refresh replaces entries by their normal date-based IDs. */
export function buildAlarmHorizon(p: AlarmDayInput) {
  const decisions = loadSpecialFastDecisions();
  const tomorrowHeat = p.dailyRhythmPlan?.heatBonusMl ?? 0;
  const built = Array.from({ length: 7 }, (_, i) => buildAlarmDay(p, addDaysIso(p.todayCairoIso, i + 1), decisions, i === 0 ? tomorrowHeat : 0));
  const days = built.map(({ day }) => day);
  const [next] = days;
  if (p.dailyRhythmPlan && next.timeZone === p.activeTimeZone) {
    const { wakeMin, suhoorStartMin } = p.dailyRhythmPlan;
    next.plan = { ...next.plan, dayStartMin: wakeMin, todaySuhoorStartMin: suhoorStartMin };
  }
  next.items = buildTomorrowItems(p, next, built[0].sunSessions ?? undefined);
  return { tomorrow: days[0], laterAlarmDays: days.slice(1) };
}

/** High-latitude summers: tonight's Isha rings after midnight, so it is queued on tomorrow's date. */
function tonightLateIsha(today: PrayerTimeItem[], tomorrow: PrayerTimeItem[]): PrayerTimeItem[] {
  const tonight = today.find((p) => p.id === 'isha');
  if (!tonight || !ishaAlarmAfterMidnight(tonight, today)) return [];
  // Tomorrow's own minute when it is late too: the one the PC and tomorrow's build use for that date.
  const next = tomorrow.find((p) => p.id === 'isha');
  return [next && ishaAlarmAfterMidnight(next, tomorrow) ? next : tonight];
}

/** Id of tonight's post-midnight Isha: it sits in the next-day batch but is still tonight's prayer. */
export function tonightLateIshaId(input: BuildExactAlarmsInput): string | null {
  const day = input.tomorrow;
  if (!day || !tonightLateIsha(input.prayers, day.prayers).length) return null;
  return lateIshaId(day);
}

function lateIshaId(day: TomorrowAlarmDay) {
  const isha = day.prayers.find((p) => p.id === 'isha');
  // A seasonal transition can put the previous night's Isha and this evening's Isha on the same date.
  const suffix = isha && !ishaAlarmAfterMidnight(isha, day.prayers) ? 'late_isha' : 'isha';
  return `prayer_${day.iso}_${suffix}`;
}

/** The home evening that is still ahead when the trip ends; the live build takes over with its own ids. */
function buildHomeEveAlarms(next: BuildExactAlarmsInput, ctx: AlarmBuildCtx, eve: NonNullable<TomorrowAlarmDay['homeEve']>): ExactAlarmEntry[] {
  const on = { ...next, todayCairoIso: eve.iso, prayers: eve.prayers, liveBlocks: eve.blocks, dayTasks: [] };
  const eveCtx = { ...ctx, msForMinuteToday: (min: number) => zonedMinuteToEpochMs(eve.iso, min, next.activeTimeZone) };
  return [
    ...buildPrayerAndSolarAlarms(on, eveCtx).filter((a) => a.id.startsWith('prayer_')).map((a) => ({ ...a, id: a.id.replace(eve.iso, `${next.todayCairoIso}_eve`) })),
    ...buildCalendarAndTaskAlarms(on, eveCtx).alarms,
  ];
}

function buildFutureDayAlarms(
  input: BuildExactAlarmsInput,
  ctx: AlarmBuildCtx,
  day: TomorrowAlarmDay,
  previous: { prayers: PrayerTimeItem[]; timeZone?: string },
  isTomorrow: boolean,
): ExactAlarmEntry[] {
  const next: BuildExactAlarmsInput = {
    ...input,
    activeTimeZone: day.timeZone ?? input.activeTimeZone,
    todayCairoIso: day.iso,
    prayers: day.prayers,
    dailyRhythmPlan: day.plan,
    hydrationToday: undefined,
    lowEnergyActive: input.lifeProfile.lowEnergyDateKey === day.iso,
    travelState: isTravelActiveOn(input.travelState, day.iso) ? input.travelState : { ...input.travelState, active: false },
  };
  const { isAsleepAt } = buildMedDayContext({ dateIso: day.iso, prayers: day.prayers, plan: day.plan });
  const nextCtx: AlarmBuildCtx = {
    ...ctx,
    msForMinuteToday: (min) => zonedMinuteToEpochMs(day.iso, min, next.activeTimeZone),
    isSilencedAt: (min, at) => input.sanctuaryOverrideUntilMs <= at && isAsleepAt(min),
  };
  // Last night's late Isha belongs to the place that night was spent in.
  // Android moves doses and water with the phone's own zone, so they stay on the active clock.
  const wallCtx = { ...nextCtx, msForMinuteToday: (min: number) => zonedMinuteToEpochMs(day.iso, min, input.activeTimeZone) };
  const lateZone = previous.timeZone ?? input.activeTimeZone;
  const lateCtx = { ...nextCtx, msForMinuteToday: (min: number) => zonedMinuteToEpochMs(day.iso, min, lateZone) };

  // Isha after midnight belongs to the following civil date.
  const lateIsha = tonightLateIsha(previous.prayers, day.prayers);
  const nextPrayers = day.prayers.filter((p) => p.id !== 'isha' || !ishaAlarmAfterMidnight(p, day.prayers));
  const { homeEve, notBeforeMs = 0 } = day;
  const isDue = (a: ExactAlarmEntry) => a.triggerAtMs >= notBeforeMs;
  return [
    ...(homeEve ? buildHomeEveAlarms(next, nextCtx, homeEve).filter(isDue) : []),
    ...buildPrayerAndSolarAlarms({ ...next, prayers: nextPrayers }, nextCtx).filter((a) => a.id.startsWith('prayer_') && isDue(a)),
    ...buildPrayerAndSolarAlarms({ ...next, prayers: lateIsha }, lateCtx).map((alarm) => ({ ...alarm, id: lateIshaId(day) })),
    ...buildMedAlarms(next, wallCtx),
    ...buildWakeAndSuhoorAlarms(next, nextCtx).filter((a) => a.id === `wake_${day.iso}` || a.id === `suhoor_${day.iso}` || a.id === `wake_core_${day.iso}`).filter(isDue),
    ...(isTomorrow ? buildTomorrowItemAlarms(next, day, nextCtx, wallCtx).filter(isDue) : []),
    ...(isTomorrow ? buildWaterAlarms({
      ...next, hydrationToday: { slots: [], cupsLogged: 0 } as unknown as BuildExactAlarmsInput['hydrationToday'],
    }, wallCtx) : []),
  ];
}

export function buildNextDayAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  if (!input.tomorrow) return [];
  const days = [input.tomorrow, ...(input.laterAlarmDays ?? [])];
  return days.flatMap((day, index) =>
    buildFutureDayAlarms(input, ctx, day, days[index - 1] ?? input, index === 0),
  );
}
