/** Prayer, sun, sleep, travel, silence and phone alarms together, as one life lived through special weeks. */
import { describe, expect, it, vi } from 'vitest';
import type { LifeProfile, MedicationItem, TravelState } from '../../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../../types/dayrhythm';

const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock('../../trueClock', () => ({ trueNowMs: () => clock.now }));

import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { buildPrayerSilenceWindows } from '../../../app/exactAlarms/prayerSilenceWindows';
import { sanitizeTravelState } from '../../../app/sanitizers';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { addDaysToIso, buildDayContext, profileLocationOf } from '../../rhythm/dayContext';
import { computeDailyRhythmPlan } from '../../rhythm/dailyPlan';
import { weekdayOfIso } from '../../prayer/prayerWindows';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { isTravelActiveOn } from '../../schedule/travelPause';
import { CAIRO, LONDON } from './fixtures.test-helpers';

const HOME: LifeProfile = {
  ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [1, 4], currentLat: CAIRO.lat, currentLng: CAIRO.lng, currentTimeZone: 'Africa/Cairo',
};
const SHIFT: Partial<LifeProfile> = { workEnabled: true, workStart24: '22:00', workEnd24: '06:00', workDays: [0, 1, 2, 3, 4, 5, 6] };
const MED = { id: 'm', name: 'دواء', time24: '09:00', times24: ['09:00'], doseNote: '', takenDateKey: '', calendarEventId: '' } as MedicationItem;
const HOME_TRAVEL = sanitizeTravelState({ active: false });

function dayAt(iso: string, profile: LifeProfile, travelState: TravelState = HOME_TRAVEL, fromMin = 0) {
  const location = isTravelActiveOn(travelState, iso) ? travelState.location : profileLocationOf(profile);
  const zone = location.timeZone!;
  const day = buildDayContext({ iso, location, timeZone: zone, profile, travelState, sunSettings: DEFAULT_SUNLIGHT_SETTINGS });
  clock.now = zonedMinuteToEpochMs(iso, fromMin, zone);
  const input = {
    activeTimeZone: zone, todayCairoIso: iso, lifeProfile: profile, dailyRhythmPlan: day.plan, prayers: day.prayers, travelState, location,
    quietMode: 'normal', quietUntilTs: null, adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0, lowEnergyActive: false,
    includePrayerAnchors: true, sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, sunlightSessions: day.sunSessions ?? [],
    waterRemindersEnabled: true, hydrationToday: undefined, targetCups: 8, medications: [MED], liveBlocks: [], habits: [], resolvedHabits: [],
  } as unknown as BuildExactAlarmsInput & { location: typeof location };
  const full = { ...input, ...buildAlarmHorizon(input) };
  return { ...day, zone, input, full, alarms: buildExactAlarms(full), silence: buildPrayerSilenceWindows(full) };
}

describe('all systems, day after day', () => {
  it.each([
    ['Ramadan and Eid', '2027-02-06', 34, {}], ['a month of night shifts', '2027-06-10', 30, SHIFT],
    ['clocks forward', '2027-04-25', 10, {}], ['clocks back', '2027-10-24', 10, SHIFT],
  ] as Array<[string, string, number, Partial<LifeProfile>]>)('%s', (_name, from, count, patch) => {
    const profile = { ...HOME, ...patch };
    const bad: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const iso = addDaysToIso(from, i);
      const d = dayAt(iso, profile);
      const ids = new Set(d.alarms.map((a) => a.id));
      if (ids.size !== d.alarms.length) bad.push(`${iso} duplicate ids`);
      const at = (min: number) => zonedMinuteToEpochMs(iso, min, d.zone);
      const trigger = (id: string) => d.alarms.find((a) => a.id === id)?.triggerAtMs;
      for (const p of d.prayers.filter((x) => x.isObligatory)) {
        if (trigger(`prayer_${iso}_${p.id}`) !== at(p.alarmMinutes)) bad.push(`${iso} ${p.id} alarm`);
        if (!d.silence.some((w) => w.startMs === at(p.adhanMinutes))) bad.push(`${iso} ${p.id} silence`);
      }
      if (trigger(`wake_${iso}`) !== at(d.plan.dayStartMin!)) bad.push(`${iso} wake alarm`);
      if (d.plan.isFastingToday && d.plan.dayStartMin! > d.prayers[0].adhanMinutes - 25) bad.push(`${iso} no time for Suhoor`);
      if ((d.plan.nightDurationMin === 0) === ids.has(`sleep_${iso}`)) bad.push(`${iso} bedtime alarm`);
      const core = d.plan.postFajrIsCore ? d.plan.postFajrStartMin! + d.plan.postFajrDurationMin! : null;
      if (trigger(`wake_core_${iso}`) !== (core === null ? undefined : at(core))) bad.push(`${iso} core wake alarm`);
      for (const s of (d.sunSessions ?? []).filter((x) => x.enabled)) {
        if (s.startMinutes < d.prayers[1].adhanMinutes || s.endMinutes > d.prayers[4].adhanMinutes) bad.push(`${iso} ${s.id} in the dark`);
      }
    }
    expect(bad.slice(0, 6)).toEqual([]);
  }, 30_000);
});

describe('a trip that starts in the middle of the day', () => {
  const trip = sanitizeTravelState({ active: true, location: LONDON, returnDate: '2027-01-13', durationMode: 'custom_date' });

  it('moves the rest of today to the new city, and the return day back home', () => {
    const d = dayAt('2027-01-11', HOME, trip, 13 * 60);
    expect(d.alarms.every((a) => a.triggerAtMs > clock.now)).toBe(true);
    const fajr = (iso: string) => d.alarms.find((a) => a.id === `prayer_${iso}_fajr`)!.triggerAtMs;
    expect(new Date(fajr('2027-01-12')).getUTCHours()).toBe(6); // London, UTC
    expect(new Date(fajr('2027-01-13')).getUTCHours()).toBe(3); // Cairo, UTC+2
  });

  it('keeps doses on the phone clock, which Android itself moves on landing', () => {
    const d = dayAt('2027-01-11', HOME, trip, 13 * 60);
    const dose = d.alarms.find((a) => a.id.startsWith('med_2027-01-13'))!;
    expect(dose.triggerAtMs).toBe(zonedMinuteToEpochMs('2027-01-13', 9 * 60, 'Europe/London'));
  });
});

describe('an early event tomorrow', () => {
  it('moves the queued phone alarm, not only the screen', () => {
    const iso = '2027-01-10';
    const d = dayAt(iso, HOME, HOME_TRAVEL, 20 * 60);
    const plan = computeDailyRhythmPlan(HOME, d.prayers, {
      todayIso: iso, tomorrowIso: '2027-01-11', todayWeekday: weekdayOfIso(iso)!, tomorrowWeekday: weekdayOfIso('2027-01-11')!,
      timeZone: d.zone, tomorrowPrayers: d.plan.tomorrowPrayers, tomorrowExtraBusy: [[240, 255]],
    });
    expect(plan.wakeMin).toBe(225);
    const live = { ...d.input, dailyRhythmPlan: plan };
    const wakes = buildExactAlarms({ ...live, ...buildAlarmHorizon(live) }).filter((a) => a.id === 'wake_2027-01-11');
    expect(wakes.map((a) => a.triggerAtMs)).toEqual([zonedMinuteToEpochMs('2027-01-11', 225, d.zone)]);
  });
});
