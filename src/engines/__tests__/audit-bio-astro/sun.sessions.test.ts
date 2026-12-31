import { describe, expect, it, vi } from 'vitest';
import type { SunlightSettings, WeatherHydrationInfo } from '../../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../../types/dayrhythm';
import { computeSolarEpochWindow, readAutoSunOverride, resolveSolarSunMode } from '../../../app/autoSunThemeStore';
import { resolveSolarPhase } from '../../../hooks/useSolarPhase';
import { validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';
import { prayersForDay } from '../../rhythm/dayContext';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { estimateSeasonalNoonUv, noonSunElevation } from '../../sunlight/seasonalUv';
import { sanitizeSunlightSettings } from '../../sunlight/sunlightSettings';
import { computeDailySunlightSessions } from '../../sunlightEngine';
import { CAIRO, CAPE_TOWN, datesOf, LONDON, OSLO, QUITO, referenceMinute, referenceNoonElevation, RIYADH, SYDNEY, TROMSO } from './fixtures.test-helpers';

const FAIR: SunlightSettings = { ...DEFAULT_SUNLIGHT_SETTINGS, skinTone: 'fair', exposureMode: 'face_hands' };
const sessionsOn = (loc: typeof CAIRO, iso: string, settings = DEFAULT_SUNLIGHT_SETTINGS, weather: WeatherHydrationInfo | null = null, busy?: Array<[number, number]>) =>
  computeDailySunlightSessions(prayersForDay(loc, iso, loc.timeZone, 0), weather, settings, 0, busy, iso, loc.lat);
/** Erythemal dose in J/m2: one UV index unit is 0.025 W/m2. */
const doseOf = (uv: number, minutes: number) => uv * 0.025 * 60 * minutes;

describe('sun sessions through a leap year', () => {
  it.each([CAIRO, RIYADH, LONDON, OSLO, CAPE_TOWN, SYDNEY, QUITO])('$id: always in daylight and never over each other', (loc) => {
    const bad: string[] = [];
    for (const iso of datesOf(2028)) {
      const sunrise = referenceMinute(loc, iso, -1, -0.833)!;
      const sunset = referenceMinute(loc, iso, 1, -0.833)!;
      // A long event around Dhuhr pushes noon as late as it can go.
      for (const busy of [undefined, [[660, 885]] as Array<[number, number]>]) {
        const day = sessionsOn(loc, iso, DEFAULT_SUNLIGHT_SETTINGS, null, busy).filter((s) => s.enabled);
        for (const s of day) if (s.startMinutes < sunrise || s.endMinutes > sunset) bad.push(`${iso} ${s.id} outside daylight`);
        for (let i = 1; i < day.length; i += 1) if (day[i].startMinutes < day[i - 1].endMinutes) bad.push(`${iso} ${day[i].id} overlaps`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 30_000);

  it('has no sessions while the polar sun stays down, and has them again in spring', () => {
    expect(sessionsOn(TROMSO, '2027-01-01').some((s) => s.enabled)).toBe(false);
    expect(sessionsOn(TROMSO, '2027-04-01').every((s) => s.enabled)).toBe(true);
  });
});

describe('UV safety', () => {
  it('without a forecast, fair skin stays under a 200 J/m2 burn dose everywhere', () => {
    const singapore = { ...QUITO, id: 'singapore', lat: 1.35, lng: 103.82, timeZone: 'Asia/Singapore' };
    for (const loc of [CAIRO, RIYADH, singapore, SYDNEY]) {
      const worst = Math.max(...datesOf(2028).map((iso) => {
        const noon = sessionsOn(loc, iso, FAIR).find((s) => s.id === 'noon')!;
        // Clear-sky UV (Madronich 2007) at the reference sun height, not the engine's own.
        const uv = 12.5 * Math.sin((referenceNoonElevation(loc, iso) * Math.PI) / 180) ** 2.42;
        return doseOf(uv, noon.durationMinutes);
      }));
      expect(worst, loc.id).toBeLessThan(200);
    }
  }, 30_000);

  it('the engine sun height is within 1.5 degrees of the reference', () => {
    for (const loc of [CAIRO, OSLO, SYDNEY, QUITO]) {
      const worst = Math.max(...datesOf(2028).map((iso) => Math.abs(noonSunElevation(iso, loc.lat) - referenceNoonElevation(loc, iso))));
      expect(worst, loc.id).toBeLessThan(1.5);
    }
  });

  it('the estimate never drops below the season table', () => {
    for (const iso of datesOf(2028)) expect(estimateSeasonalNoonUv(iso, 30)).toBeGreaterThanOrEqual(estimateSeasonalNoonUv(iso));
  });

  it('a session moved into a stronger hour is cut to that hour', () => {
    const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, uvIndex: hour === 13 || hour === 14 ? 9 : 2, cloudCover: 0, tempC: 30 }));
    const weather = { currentTempC: 30, hourly } as unknown as WeatherHydrationInfo;
    const moved = sessionsOn(CAIRO, '2026-06-21', FAIR, weather, [[700, 799]]).find((s) => s.id === 'noon')!;
    expect(moved.startMinutes).toBeGreaterThanOrEqual(800);
    expect(moved.uvIndex).toBe(9);
    expect(doseOf(9, moved.durationMinutes)).toBeLessThan(200);
  });

  it('custom minutes keep the limits the engine uses, on every way in', () => {
    const stored = sanitizeSunlightSettings({ sessions: { noon: { customMinutes: 1e9 }, morning: { customMinutes: -4 } } });
    expect([stored.sessions.noon.customMinutes, stored.sessions.morning.customMinutes]).toEqual([30, 5]);
    const patch = validateAndNormalizeSettingsPatch(DEFAULT_LIFE_PROFILE, { sunlightSettings: { sessions: { noon: { customMinutes: 60 } } } } as never);
    expect(patch.sunlightPatch?.sessions?.noon?.customMinutes).toBe(30);
    expect(patch.warnings).toHaveLength(1);
  });
});

describe('day and night switching', () => {
  it('a sunset after midnight keeps the day a day (Reykjavik, 21 June)', () => {
    const [sunrise, sunset] = [175, 4];
    expect([0, 3, 4, 100, 175, 780, 1439].map((m) => resolveSolarSunMode(m, sunrise, sunset)))
      .toEqual([true, true, false, false, true, true, true]);
    expect(resolveSolarPhase(780, 120, sunrise, sunset)).toBe('day');
    const at = (min: number) => zonedMinuteToEpochMs('2026-06-21', min, 'Atlantic/Reykjavik');
    const next = (min: number) => {
      const w = computeSolarEpochWindow({ todayIso: '2026-06-21', timeZone: 'Atlantic/Reykjavik', sunriseMin: sunrise, maghribMin: sunset, nowMs: at(min) });
      return [w.nextBoundaryEpochMs, w.nextSunMode];
    };
    expect([next(1), next(60), next(780)]).toEqual([[at(4), false], [at(175), true], [at(1444), false]]);
  });

  it('ignores a corrupt theme override that would never end', () => {
    vi.stubGlobal('window', { localStorage: { getItem: () => JSON.stringify({ sunMode: true, untilEpochMs: 9e15 }) } });
    expect(readAutoSunOverride(1_000)).toBeNull();
    vi.unstubAllGlobals();
  });
});
