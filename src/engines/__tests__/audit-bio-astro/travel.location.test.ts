import { describe, expect, it, vi } from 'vitest';
import type { TravelState } from '../../../types/dayrhythm';

vi.mock('../../trueClock', () => ({ trueNowMs: () => Date.parse('2026-12-04T00:00:00Z') }));

import { buildTravelFromPatch } from '../../../app/buildTravelFromPatch';
import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { buildAlarmHorizon } from '../../../app/exactAlarms/nextDayAlarms';
import { acceptsStartupFix, wantsStartupFix } from '../../../app/gpsGuards';
import { sanitizeTravelState } from '../../../app/sanitizers';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { buildDayContext, prayersForDay, profileLocationOf } from '../../rhythm/dayContext';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { CAIRO } from './fixtures.test-helpers';

const TOKYO = { ...CAIRO, id: 'tokyo', nameAr: 'طوكيو', nameEn: 'Tokyo', lat: 35.6762, lng: 139.6503, timeZone: 'Asia/Tokyo' };
const profile = {
  ...DEFAULT_LIFE_PROFILE, fastingDays: [], currentCityName: 'القاهرة', currentLat: CAIRO.lat, currentLng: CAIRO.lng, currentTimeZone: 'Africa/Cairo',
};
const trip = (patch: Partial<TravelState> = {}): TravelState => sanitizeTravelState({ active: true, location: TOKYO, returnDate: '2026-12-06', durationMode: 'custom_date', ...patch });

describe('alarms queued across the end of a trip', () => {
  it('ring on trip time while away and on home time from the return date', () => {
    const base = {
      activeTimeZone: 'Asia/Tokyo', todayCairoIso: '2026-12-04', lifeProfile: profile, travelState: trip(), location: TOKYO,
      quietMode: 'normal', quietUntilTs: null, adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0, lowEnergyActive: false,
      includePrayerAnchors: true, sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, sunlightSessions: [], waterRemindersEnabled: false,
      hydrationToday: undefined, targetCups: 8, medications: [], liveBlocks: [], habits: [], resolvedHabits: [],
    } as const;
    const { plan, prayers } = buildDayContext({ iso: '2026-12-04', location: TOKYO, timeZone: 'Asia/Tokyo', profile });
    const input = { ...base, dailyRhythmPlan: plan, prayers } as unknown as BuildExactAlarmsInput;
    const alarms = buildExactAlarms({ ...input, ...buildAlarmHorizon({ ...base }) });
    const fajrAt = (iso: string) => alarms.find((a) => a.id === `prayer_${iso}_fajr`)?.triggerAtMs;
    const expected = (iso: string, loc: typeof CAIRO) =>
      zonedMinuteToEpochMs(iso, prayersForDay(loc, iso, loc.timeZone, 0)[0].alarmMinutes, loc.timeZone!);
    expect(fajrAt('2026-12-05')).toBe(expected('2026-12-05', TOKYO));
    for (const iso of ['2026-12-06', '2026-12-07']) expect(fajrAt(iso)).toBe(expected(iso, profileLocationOf(profile) as typeof CAIRO));
  });
});

describe('stored trips', () => {
  it('a trip without a usable place is over, so prayer times stay real', () => {
    for (const location of [{ ...TOKYO, lng: undefined }, { ...TOKYO, lat: 999 }, { ...TOKYO, lat: Number.NaN }]) {
      const t = trip({ location: location as never });
      expect(t.active).toBe(false);
      expect(prayersForDay(t.location, '2026-12-04', t.location.timeZone).every((p) => Number.isFinite(p.adhanMinutes))).toBe(true);
    }
  });

  it('drops a return date and options that can never apply', () => {
    const t = trip({ returnDate: 'soon', durationMode: 'forever' as never, deferredCategories: ['water', 'x'] as never });
    expect([t.returnDate, t.durationMode, t.deferredCategories]).toEqual([undefined, 'until_return', ['water']]);
    expect(trip().returnDate).toBe('2026-12-06');
  });

  it('a return date alone does not start a trip', () => {
    const idle = sanitizeTravelState({ active: false });
    expect(buildTravelFromPatch(idle, { returnDate: '2026-12-20' }, profile, new Date('2026-12-04T10:00:00Z'))?.active).toBe(false);
    expect(buildTravelFromPatch(idle, { cityName: 'لندن' }, profile, new Date('2026-12-04T10:00:00Z'))?.active).toBe(true);
  });
});

describe('home location', () => {
  const patch = (p: object) => validateAndNormalizeSettingsPatch(profile, p as never);

  it('city, zone and coordinates always move together', () => {
    expect(patch({ currentCityName: 'لندن' }).profilePatch).toMatchObject({ currentTimeZone: 'Europe/London', currentLat: expect.closeTo(51.5, 0) });
    expect(patch({ currentTimeZone: 'Asia/Tokyo' }).profilePatch).toMatchObject({ currentCityName: 'طوكيو', currentLat: expect.closeTo(35.7, 0) });
    const moved = patch({ currentLat: 24.71, currentLng: 46.68 });
    expect(moved.profilePatch.currentTimeZone).toBe('Asia/Riyadh');
    expect(moved.diffs.map((d) => d.key)).toContain('currentCoordinates');
  });

  it.each([{ currentTimeZone: 'Mars/X' }, { currentCityName: 'مدينة لا وجود لها' }, { currentLat: 30 }, { currentLat: 91, currentLng: 0 }])(
    'refuses %o', (p) => {
      const r = patch(p);
      expect(r.errors).toHaveLength(1);
      expect(r.profilePatch).toEqual({});
    });
});

describe('GPS at startup', () => {
  const home = { ...profile, currentLat: 30.5, currentLng: 31.5, locationSource: 'gps' as const };
  it('stays off when automatic location is off and home is known', () => {
    expect(wantsStartupFix({ ...home, autoLocationSync: false })).toBe(false);
    expect(wantsStartupFix({ ...home, autoLocationSync: true })).toBe(true);
    expect(wantsStartupFix({ ...home, autoLocationSync: false, locationSource: 'zone' })).toBe(true);
  });
  it('never trades a precise home for a coarse fix', () => {
    expect([20, 5_000].map((m) => acceptsStartupFix(home, m))).toEqual([true, false]);
    expect(acceptsStartupFix({ ...home, locationSource: 'zone' }, 5_000)).toBe(true);
  });
});
