/** Owner decision: the last night of a trip stays on the trip city's clock until its midnight, then home takes over. */
import { describe, expect, it, vi } from 'vitest';

const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock('../../trueClock', () => ({ trueNowMs: () => clock.now }));

import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { buildPrayerSilenceWindows } from '../../../app/exactAlarms/prayerSilenceWindows';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../../app/sanitizers';
import { sanitizeMedicationItem } from '../../../firebase/medSanitizers';
import { DEFAULT_SUNLIGHT_SETTINGS, type GeoLocation, type TravelState } from '../../../types/dayrhythm';
import { prayersForDay } from '../../rhythm/dayContext';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { liveDay } from './live.test-helpers';
import { CITIES } from './world.test-helpers';

const { cairo, newYork } = CITIES;
const tokyo: GeoLocation = { ...cairo, id: 'tokyo', nameAr: 'tokyo', lat: 35.6762, lng: 139.6503, timeZone: 'Asia/Tokyo' };
const [LAST, BACK] = ['2026-12-05', '2026-12-06'];
const profile = sanitizeLifeProfile({
  currentTimeZone: cairo.timeZone!, currentLat: cairo.lat, currentLng: cairo.lng, currentCityName: 'القاهرة', fastingDays: [], adhanLeadMinutes: 0,
});
const med = sanitizeMedicationItem({ id: 'm', name: 'm', time24: '06:00', daysOfWeek: [], remainingDoses: -1 });

/** What the phone holds on the last evening, refreshed at 18:00 in the trip city. */
function lastEvening(away: GeoLocation) {
  const zone = away.timeZone!;
  clock.now = zonedMinuteToEpochMs(LAST, 1080, zone);
  const travelState = sanitizeTravelState({ active: true, location: away, returnDate: BACK } as Partial<TravelState>);
  const day = liveDay({ iso: LAST, location: away, timeZone: zone, profile });
  const base = {
    activeTimeZone: zone, todayCairoIso: LAST, lifeProfile: profile, travelState, location: away, quietMode: 'normal', quietUntilTs: null,
    adhanOverrideSilent: true, sanctuaryOverrideUntilMs: 0, lowEnergyActive: false, includePrayerAnchors: true,
    sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, sunlightSessions: [], waterRemindersEnabled: false, hydrationToday: undefined, targetCups: 8,
    medications: [med], liveBlocks: [], habits: [], resolvedHabits: [], dailyRhythmPlan: day.plan, prayers: day.prayers,
  } as unknown as BuildExactAlarmsInput & { location: GeoLocation };
  const input = { ...base, ...buildAlarmHorizon(base) };
  return {
    alarms: buildExactAlarms(input), silence: buildPrayerSilenceWindows(input), midnight: zonedMinuteToEpochMs(BACK, 0, zone),
    tonight: day.prayers.filter((p) => p.isObligatory).map((p) => zonedMinuteToEpochMs(LAST, p.alarmMinutes, zone)),
  };
}
const homeAdhans = (...isos: string[]) => isos.flatMap((iso) => prayersForDay(cairo, iso, cairo.timeZone, 0)
  .filter((p) => p.isObligatory).map((p) => zonedMinuteToEpochMs(iso, p.alarmMinutes, cairo.timeZone!)));
const until = Date.parse(`${BACK}T21:59:00Z`); // end of the return day in Cairo

describe('the last night of a trip', () => {
  it.each([['New York', newYork], ['Tokyo', tokyo]] as const)('%s keeps its own prayers until midnight, then home prayers ring, none missed', (_name, away) => {
    const { alarms, midnight, tonight } = lastEvening(away);
    const prayers = alarms.filter((a) => a.id.startsWith('prayer_') && a.triggerAtMs <= until).map((a) => a.triggerAtMs);
    const expected = [...tonight.filter((t) => t > clock.now), ...homeAdhans(LAST, BACK).filter((t) => t >= midnight)].sort((a, b) => a - b);
    expect(prayers).toEqual(expected);
    const ids = alarms.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('home Fajr and the home wake-up do not ring, or silence the phone, at night in New York', () => {
    const { alarms, silence, midnight } = lastEvening(newYork);
    const early = alarms.filter((a) => a.triggerAtMs < midnight).map((a) => a.id);
    expect(early.filter((id) => id.includes(BACK) && !id.startsWith('med_'))).toEqual([]);
    const isha = Math.max(...silence.filter((w) => w.startMs < midnight).map((w) => w.startMs));
    expect(new Date(isha).toLocaleString('en-CA', { timeZone: newYork.timeZone, hour: '2-digit', hour12: false })).toMatch(/18|19/);
    expect(silence.every((w) => w.startMs < midnight ? w.endMs <= midnight : true)).toBe(true);
  });

  it('doses keep the clock the user is on', () => {
    const { alarms } = lastEvening(newYork);
    expect(alarms.find((a) => a.id.startsWith(`med_${BACK}_m`))?.triggerAtMs).toBe(zonedMinuteToEpochMs(BACK, 360, newYork.timeZone!));
  });
});
