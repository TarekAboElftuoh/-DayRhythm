import type {
  DailyRhythmPlan, GeoLocation, GoogleCalendarEventItem, LifeProfile, PrayerTimeItem, SunlightSettings, TravelState,
} from '../../types/dayrhythm';
import { ishaAlarmAfterMidnight } from '../../engines/prayer/prayerWindows';
import { buildDayContext, eventBusyAround, profileLocationOf } from '../../engines/rhythm/dayContext';
import { buildMedDayContext } from '../../engines/rhythm/medDayContext';
import { zonedMinuteToEpochMs } from '../../engines/rhythm/zonedAlarmTime';
import { isTravelActiveOn } from '../../engines/schedule/travelPause';
import { loadSpecialFastDecisions } from '../../utils/specialFastDecisions';
import { buildMedAlarms, buildWaterAlarms } from './medWaterAlarms';
import { addDaysIso, buildPrayerAndSolarAlarms, buildWakeAndSuhoorAlarms } from './prayerSunAlarms';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry, TomorrowAlarmDay } from './types';

/** Tomorrow's own date, prayers and plan (fasting included), same model as the Tomorrow card. */
type AlarmDayInput = {
  todayCairoIso: string;
  location: GeoLocation;
  activeTimeZone: string;
  lifeProfile: LifeProfile;
  travelState: TravelState;
  /** The live plan: it knows tonight's events, so tomorrow's wake-up is taken from it. */
  dailyRhythmPlan?: DailyRhythmPlan;
  /** Events and sun sessions move the rest of the coming days. */
  calendarEvents?: GoogleCalendarEventItem[];
  sunlightSettings?: SunlightSettings;
};

function buildAlarmDay(p: AlarmDayInput, iso: string, decisions: ReturnType<typeof loadSpecialFastDecisions>): TomorrowAlarmDay {
  // From the return date on the user is home: that day's prayers and clock are the home ones.
  const home = p.travelState.active && !isTravelActiveOn(p.travelState, iso) ? profileLocationOf(p.lifeProfile) : null;
  const timeZone = home?.timeZone ?? p.activeTimeZone;
  const calendarPaused = isTravelActiveOn(p.travelState, iso) && p.travelState.deferredCategories?.includes('calendar');
  const { prayers, plan } = buildDayContext({
    iso,
    location: home ?? p.location,
    timeZone,
    profile: p.lifeProfile,
    travelState: p.travelState,
    specialFastDecisions: decisions,
    sunSettings: p.sunlightSettings?.sessions ? p.sunlightSettings : undefined,
    ...eventBusyAround(calendarPaused ? [] : p.calendarEvents ?? [], iso, timeZone),
  });
  return { iso, prayers, plan, timeZone };
}

export function buildTomorrowAlarmDay(p: AlarmDayInput): TomorrowAlarmDay {
  return buildAlarmDay(p, addDaysIso(p.todayCairoIso, 1), loadSpecialFastDecisions());
}

/** Seven future local dates. A later refresh replaces entries by their normal date-based IDs. */
export function buildAlarmHorizon(p: AlarmDayInput) {
  const decisions = loadSpecialFastDecisions();
  const days = Array.from({ length: 7 }, (_, i) => buildAlarmDay(p, addDaysIso(p.todayCairoIso, i + 1), decisions));
  const [next] = days;
  if (p.dailyRhythmPlan && next.timeZone === p.activeTimeZone) {
    const { wakeMin, suhoorStartMin } = p.dailyRhythmPlan;
    next.plan = { ...next.plan, dayStartMin: wakeMin, todaySuhoorStartMin: suhoorStartMin };
  }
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
  return [
    ...buildPrayerAndSolarAlarms({ ...next, prayers: nextPrayers }, nextCtx).filter((a) => a.id.startsWith('prayer_')),
    ...buildPrayerAndSolarAlarms({ ...next, prayers: lateIsha }, lateCtx).map((alarm) => ({ ...alarm, id: lateIshaId(day) })),
    ...buildMedAlarms(next, wallCtx),
    ...buildWakeAndSuhoorAlarms(next, nextCtx).filter((a) => a.id === `wake_${day.iso}` || a.id === `suhoor_${day.iso}` || a.id === `wake_core_${day.iso}`),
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
