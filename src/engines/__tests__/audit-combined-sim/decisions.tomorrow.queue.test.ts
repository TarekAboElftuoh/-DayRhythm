/** Owner decision: the phone holds tomorrow's events, tasks and habits, as tomorrow's own build will ring them. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { MAGNET_RING_STORAGE_KEY } from '../../../app/magnetRingLedger';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../../app/sanitizers';
import { migrateDayTask } from '../../../components/dashboard/dayTaskModel';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import type { TravelState } from '../../../types/dayrhythm';
import { addDaysToIso } from '../../rhythm/dayContext';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { liveDay } from './live.test-helpers';
import { liveOneDay, phoneAlarms } from './multiday.test-helpers';
import { CITIES, DATES, eventOn, makeWorld } from './world.test-helpers';

const ITEM = /^(event|daytask|habit)_/;
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('tomorrow in the queue', { timeout: 20_000 }, () => {
  it('equals what tomorrow builds for itself after midnight, in every kind of day', () => {
    let compared = 0;
    for (let seed = 1; seed <= 45; seed++) {
      const iso = DATES[seed % DATES.length];
      const tomorrow = makeWorld(seed, { iso }, { tasks: 8, habits: 6, meds: 0, events: 3 });
      const today = { ...tomorrow, iso: addDaysToIso(iso, -1) };
      const facts = (w: typeof today) => phoneAlarms(w, liveOneDay(w))
        .filter((a) => ITEM.test(a.id) && a.id.includes(`_${iso}_`))
        .map((a) => `${a.id} ${a.triggerAtMs} ${a.key} ${a.title}`).sort();
      const queued = facts(today).filter((f) => !f.includes(` ${zonedMinuteToEpochMs(iso, 0, tomorrow.timeZone)} `));
      expect(queued, `seed ${seed} ${iso}`).toEqual(facts(tomorrow));
      compared += queued.length;
    }
    expect(compared).toBeGreaterThan(200);
  });

  const { cairo, newYork } = CITIES;
  const TZ = cairo.timeZone!;
  const [TODAY, NEXT] = ['2026-03-25', '2026-03-26'];
  const profile = sanitizeLifeProfile({ currentTimeZone: TZ, currentLat: cairo.lat, currentLng: cairo.lng, fastingDays: [] });
  const habit = sanitizeDynamicHabit({ id: 'h', title: 'h', status: 'active', anchor: 'after-fajr', durationMin: 15, completedDates: [], magnet: { period: 'fajr', edge: 'after' } });
  const row = (id: string, patch: object) => migrateDayTask({ id, title: id, scheduledDate: NEXT, scheduledTime: '06:30', durationMin: 10, createdAt: 1, updatedAtMs: 1, ...patch }, id);
  const queue = (over: Record<string, unknown> = {}, place = cairo) => {
    const zone = place.timeZone!;
    vi.useFakeTimers({ now: zonedMinuteToEpochMs(TODAY, 1300, zone) });
    const day = liveDay({ iso: TODAY, location: place, timeZone: zone, profile });
    const base = {
      activeTimeZone: zone, todayCairoIso: TODAY, lifeProfile: profile, travelState: sanitizeTravelState({}), location: place, quietMode: 'normal',
      quietUntilTs: null, adhanOverrideSilent: true, sanctuaryOverrideUntilMs: 0, lowEnergyActive: false, includePrayerAnchors: true,
      sunlightSettings: { enabled: false }, sunlightSessions: [], waterRemindersEnabled: false, hydrationToday: undefined, targetCups: 8, medications: [],
      liveBlocks: [], dayTasks: [], habits: [], resolvedHabits: [], dailyRhythmPlan: day.plan, prayers: day.prayers, ...over,
    };
    return buildExactAlarms({ ...base, ...buildAlarmHorizon(base as never) } as unknown as BuildExactAlarmsInput);
  };
  const items = (over: Record<string, unknown>, place = cairo) => queue(over, place).filter((a) => ITEM.test(a.id)).map((a) => a.id);

  it('leaves out finished tasks, events put off, and the rest of an event that began tonight', () => {
    const allDayTasks = [row('open', {}), row('done', { completed: true }), row('untimed', { scheduledTime: undefined })];
    expect(items({ allDayTasks })).toEqual([`daytask_${NEXT}_open_390`]);
    const overnight = eventOn(TODAY, TZ, 'night', 1380, 180);
    const early = eventOn(NEXT, TZ, 'early', 400, 30);
    expect(items({ calendarEvents: [overnight, early] })).toEqual([`event_${NEXT}_gcal_primary_early_400`]);
    expect(items({ calendarEvents: [early], needsAuth: true })).toEqual([]);
    const travelState = sanitizeTravelState({ active: true, location: cairo, returnDate: '2026-04-02', deferredCategories: ['calendar', 'tasks'] } as Partial<TravelState>);
    expect(items({ calendarEvents: [early], allDayTasks, travelState })).toEqual([]);
  });

  it('never pushes a prayer or a dose out of the 120', () => {
    const many = Array.from({ length: 140 }, (_, i) => row(`t${i}`, { title: `t${i}`, scheduledTime: `${String(8 + Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}` }));
    const prayers = (alarms: ReturnType<typeof queue>) => alarms.filter((a) => a.kind === 'prayer').map((a) => a.id);
    const full = queue({ allDayTasks: many });
    expect(full).toHaveLength(120);
    expect(prayers(full)).toEqual(prayers(queue()));
  });

  it("queuing tomorrow leaves today's habit ring record alone", () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); }, removeItem: () => {} });
    store.set(MAGNET_RING_STORAGE_KEY, JSON.stringify({ date: TODAY, minutes: { h: 300 } }));
    expect(items({ habits: [habit] })).toHaveLength(1);
    expect(JSON.parse(store.get(MAGNET_RING_STORAGE_KEY)!)).toEqual({ date: TODAY, minutes: { h: 300 } });
  });

  it('on the last night of a trip, events keep their real moment and ring once', () => {
    const travelState = sanitizeTravelState({ active: true, location: newYork, returnDate: NEXT } as Partial<TravelState>);
    const meeting = eventOn(NEXT, TZ, 'home', 600, 45); // 10:00 in Cairo, 4:00 in New York
    const evening = eventOn(NEXT, TZ, 'past', 240, 45); // 4:00 in Cairo is still the last evening away
    const rings = queue({ travelState, calendarEvents: [meeting, evening], liveBlocks: [] }, newYork).filter((a) => a.id.startsWith('event_'));
    expect(rings.map((a) => [a.id, a.triggerAtMs])).toEqual([[`event_${NEXT}_gcal_primary_home_600`, Date.parse(meeting.start)]]);
  });
});
