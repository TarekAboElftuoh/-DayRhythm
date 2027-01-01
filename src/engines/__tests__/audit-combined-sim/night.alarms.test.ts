/** Nights that cross midnight: the bedtime alert, charge silence, future alarm days and tomorrow's plan. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LifeProfile, TravelState } from '../../../types/dayrhythm';
import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { input as alarmInput } from '../../../app/exactAlarmTestFixtures';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { buildSleepSilenceWindows } from '../../../app/exactAlarms/prayerSilenceWindows';
import { checkSleepReminder } from '../../../app/reminderCheckers/sleepSuhoorCheckers';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../../app/sanitizers';
import { addDaysToIso } from '../../rhythm/dayContext';
import { sleepContextFor } from '../../rhythm/sleepContext';
import { nightsAround, sleepNightOf } from '../../rhythm/sleepHabitWindow';
import { buildScreenShieldSyncPayload, getActiveScreenShieldState } from '../../screenShieldEngine';
import { buildTomorrowTimeline } from '../../rhythm/tomorrowTimeline';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { liveDay } from './live.test-helpers';
import { CITIES, eventOn } from './world.test-helpers';

const cairo = CITIES.cairo;
const TZ = cairo.timeZone!;
const profileIn = (patch: Partial<LifeProfile> = {}, city = cairo) => sanitizeLifeProfile({
  currentTimeZone: city.timeZone!, currentLat: city.lat, currentLng: city.lng, currentCityName: city.nameAr, ...patch,
});
const lateShift = { workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays: [0, 1, 2, 3, 4] };
afterEach(() => { vi.useRealTimers(); });

type Call = [iso: string, minute: number];
/** Walks the real clock, rebuilding each minute like the app, and returns when the bedtime alert came up. */
function bedtimeAlerts(profile: LifeProfile, fromIso: string, days: number, city = cairo) {
  const zone = city.timeZone!;
  const web: Call[] = [];
  const native: Call[] = [];
  const wanted: Call[] = [];
  for (let i = 0; i < days; i++) {
    const iso = addDaysToIso(fromIso, i);
    const day = liveDay({ iso, location: city, timeZone: zone, profile });
    const { morningStartMin, dawnMin, tonightMin } = sleepNightOf(day.plan);
    if (morningStartMin > 0 && morningStartMin < dawnMin) wanted.push([iso, morningStartMin]);
    if (tonightMin < 1440) wanted.push([iso, tonightMin]);
    const fired = new Set<string>();
    for (let min = 0; min < 1440; min += 5) {
      const params = {
        dailyRhythmPlan: day.plan, lifeProfile: profile, quietMode: 'normal', activeSanctuary: { type: 'none' },
        firedReminderKeysRef: { current: fired }, triggerTaskAlert: () => { web.push([iso, min]); return true; },
      } as unknown as Parameters<typeof checkSleepReminder>[0];
      checkSleepReminder(params, {
        todayIso: iso, canFireScheduled: (_key: string, at: number) => at >= min && at < min + 5,
      } as unknown as Parameters<typeof checkSleepReminder>[1]);
      vi.useFakeTimers({ now: zonedMinuteToEpochMs(iso, min, zone) - 60_000 });
      const base: BuildExactAlarmsInput = alarmInput({
        activeTimeZone: zone, todayCairoIso: iso, lifeProfile: profile, dailyRhythmPlan: day.plan, prayers: day.prayers,
        liveBlocks: [], habits: [], sunlightSessions: [], sunlightSettings: { enabled: false } as BuildExactAlarmsInput['sunlightSettings'],
      });
      const next = min % 60 === 0 ? buildExactAlarms(base).filter((a) => /^sleep_\d/.test(a.id)) : [];
      for (const a of next) {
        const at = Math.round((a.triggerAtMs - zonedMinuteToEpochMs(iso, 0, zone)) / 60_000);
        if (at >= min && at < min + 60) native.push([iso, at]);
      }
      vi.useRealTimers();
    }
  }
  return { web: web.map(([d, m]) => `${d} ${Math.floor(m / 5)}`), native: native.map(([d, m]) => `${d} ${m}`), wanted };
}

describe('bedtime alert', () => {
  it('comes once a night at the real bedtime, before and after midnight, on web and phone', () => {
    const run = bedtimeAlerts(profileIn(lateShift), '2026-01-03', 9);
    expect(run.wanted.some(([, m]) => m < 300)).toBe(true);
    expect(run.web).toEqual(run.wanted.map(([d, m]) => `${d} ${Math.floor(m / 5)}`));
    expect(run.native).toEqual(run.wanted.map(([d, m]) => `${d} ${m}`));
  }, 30_000);

  it('holds in a London summer', () => {
    const run = bedtimeAlerts(profileIn({}, CITIES.london), '2026-07-13', 5, CITIES.london);
    expect(run.web).toEqual(run.wanted.map(([d, m]) => `${d} ${Math.floor(m / 5)}`));
    expect(run.native).toEqual(run.wanted.map(([d, m]) => `${d} ${m}`));
  }, 30_000);
});

describe('charge alarm silence', () => {
  it('covers exactly the minutes the plan calls sleep, on uneven nights', () => {
    for (const patch of [lateShift, { fastingDays: [1, 4] }]) {
      const profile = profileIn(patch);
      for (let i = 0; i < 9; i++) {
        const iso = addDaysToIso('2026-01-03', i);
        const { plan } = liveDay({ iso, location: cairo, timeZone: TZ, profile });
        vi.useFakeTimers({ now: zonedMinuteToEpochMs(iso, 1, TZ) });
        const windows = buildSleepSilenceWindows({ activeTimeZone: TZ, dailyRhythmPlan: plan, sanctuaryOverrideUntilMs: 0 });
        vi.useRealTimers();
        const night = sleepNightOf(plan);
        for (let min = 5; min < 1440; min += 5) {
          const at = zonedMinuteToEpochMs(iso, min, TZ);
          const asleep = (min >= night.morningStartMin && min < night.dawnMin) || min >= night.tonightMin
            || Boolean(night.coreMin && min >= night.coreMin[0] && min < night.coreMin[1]);
          expect(windows.some((w) => at >= w.startMs && at < w.endMs), `${iso} ${min}`).toBe(asleep);
        }
      }
    }
  });
});

describe('evening dimming', () => {
  it('follows the night being slept, not the next one', () => {
    const profile = profileIn(lateShift);
    for (let i = 0; i < 9; i++) {
      const iso = addDaysToIso('2026-01-03', i);
      const { plan } = liveDay({ iso, location: cairo, timeZone: TZ, profile });
      const night = sleepNightOf(plan);
      const stageAt = (min: number) => {
        const nowMs = zonedMinuteToEpochMs(iso, min, TZ);
        const payload = buildScreenShieldSyncPayload({ enabled: true, pcGrayscale: false, snoozeUntilEpochMs: 0 }, {
          bedtimeMin: plan.bedtimeMin, wakeMin: plan.wakeMin, timeZone: TZ, nowMs, nights: nightsAround(plan),
        });
        return getActiveScreenShieldState(payload, nowMs).activeStage;
      };
      if (night.morningStartMin < night.dawnMin) expect([stageAt(night.morningStartMin + 1), stageAt(night.dawnMin - 1)], iso).toEqual([3, 3]);
      expect(stageAt(night.dawnMin + 1), iso).toBe(0);
      if (night.tonightMin < 1460) expect(stageAt(night.tonightMin - 20), iso).toBe(3);
    }
  });
});

describe('a trip with the calendar paused', () => {
  it('plans tonight and tomorrow without the paused events', () => {
    const travelState = sanitizeTravelState({ active: true, location: cairo, deferredCategories: ['calendar'] } as Partial<TravelState>);
    const calendarEvents = [eventOn('2026-01-10', TZ, 'late', 1260, 200)];
    const busy = (state?: TravelState) => sleepContextFor({ location: cairo, todayIso: '2026-01-10', timeZone: TZ, adhanLeadMinutes: 0, calendarEvents, travelState: state });
    expect(busy(travelState).extraBusy).toEqual([]);
    expect(busy().extraBusy).toHaveLength(1);
  });
});

describe('future days', () => {
  it('alarms after the trip use the home city and its clock', () => {
    const travelState = sanitizeTravelState({ active: true, location: CITIES.newYork, returnDate: '2026-07-12' } as Partial<TravelState>);
    const profile = profileIn();
    const { tomorrow, laterAlarmDays } = buildAlarmHorizon({
      todayCairoIso: '2026-07-10', location: CITIES.newYork, activeTimeZone: CITIES.newYork.timeZone!, lifeProfile: profile, travelState,
    });
    vi.useFakeTimers({ now: Date.parse('2026-07-10T16:00:00Z') });
    const alarms = buildExactAlarms(alarmInput({
      activeTimeZone: CITIES.newYork.timeZone!, todayCairoIso: '2026-07-10', lifeProfile: profile, travelState, includePrayerAnchors: true,
      liveBlocks: [], habits: [], tomorrow, laterAlarmDays,
    }));
    const rings = (iso: string, id: 'fajr' | 'dhuhr') => alarms.find((a) => a.id === `prayer_${iso}_${id}`)?.triggerAtMs;
    const at = (iso: string, id: string) => zonedMinuteToEpochMs(iso,
      liveDay({ iso, location: cairo, timeZone: TZ, profile }).prayers.find((p) => p.id === id)!.adhanMinutes, TZ);
    // Cairo's Fajr on the return date is still the last evening in New York.
    expect(rings('2026-07-12', 'fajr')).toBeUndefined();
    expect([rings('2026-07-12', 'dhuhr'), rings('2026-07-13', 'fajr')]).toEqual([at('2026-07-12', 'dhuhr'), at('2026-07-13', 'fajr')]);
  });

  it('tomorrow is planned like it will be lived, events around it included', () => {
    const iso = '2026-01-10';
    const profile = profileIn({ workDayNapPolicy: 'after_work' });
    for (const [offset, start, length] of [[-1, 1290, 200], [0, 780, 120], [0, 1200, 300], [1, 180, 90], [1, 30, 60]]) {
      const calendarEvents = [eventOn(addDaysToIso(iso, offset), TZ, 'e', start, length)];
      const live = liveDay({ iso, location: cairo, timeZone: TZ, profile, calendarEvents }).plan;
      const preview = buildTomorrowTimeline({ tomorrowIso: iso, location: cairo, timeZone: TZ, profile, calendarEvents }).plan;
      const { tomorrow } = buildAlarmHorizon({
        todayCairoIso: addDaysToIso(iso, -1), location: cairo, activeTimeZone: TZ, lifeProfile: profile,
        travelState: sanitizeTravelState({}), calendarEvents,
      });
      const facts = (p: typeof live) => [p.dayStartMin, p.bedtimeAbsMin, p.wakeMin, p.qailulahStartMin, p.hydrationSlots.map((s) => s.timeMinutes)];
      expect(facts(preview), `${offset} ${start}`).toEqual(facts(live));
      expect(facts(tomorrow.plan), `${offset} ${start}`).toEqual(facts(live));
    }
  });
});
