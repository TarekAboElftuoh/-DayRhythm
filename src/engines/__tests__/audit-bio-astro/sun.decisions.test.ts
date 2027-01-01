import { describe, expect, it } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, type SunlightSettings, type WeatherHydrationInfo } from '../../../types/dayrhythm';
import { computeSunlightSessionsWithCloud } from '../../../app/sunlightHelpers';
import { buildSunlightAlarms } from '../../../app/exactAlarms/prayerSunAlarms';
import type { AlarmBuildCtx, BuildExactAlarmsInput } from '../../../app/exactAlarms/types';
import { computeDailySunlightSessions } from '../../sunlightEngine';
import { prayersForDay } from '../../rhythm/dayContext';
import { CAIRO } from './fixtures.test-helpers';

const prayers = prayersForDay(CAIRO, '2027-06-21', CAIRO.timeZone, 0);
const settings = (patch: Partial<SunlightSettings>): SunlightSettings => ({ ...DEFAULT_SUNLIGHT_SETTINGS, enabled: true, ...patch });
const sessions = (s: SunlightSettings, weather: WeatherHydrationInfo | null = null, blocks: Array<[number, number]> = []) =>
  computeDailySunlightSessions(prayers, weather, s, 0, blocks, '2027-06-21', CAIRO.lat);
const ring = (leadMinutes: number) => {
  const list = sessions(settings({ leadMinutes }));
  const morning = list.find((x) => x.id === 'morning')!;
  const alarms = buildSunlightAlarms(
    { sunlightSessions: list, sunlightSettings: settings({ leadMinutes }), todayCairoIso: '2027-06-21', lowEnergyActive: false } as unknown as BuildExactAlarmsInput,
    { nowMs: 0, snoozeMinutes: 5, msForMinuteToday: (m: number) => m * 60_000 + 60_000, isSilencedAt: () => false } as unknown as AlarmBuildCtx,
    false,
  );
  const start = alarms.find((a) => a.id === 'sunlight_start_2027-06-21_morning')!;
  return { early: morning.startMinutes - (start.triggerAtMs - 60_000) / 60_000, title: start.title };
};

describe('#5 the reminder lead time moves the sun alarm', () => {
  it.each([0, 2, 15])('rings %i minutes ahead and says so', (lead) => {
    const { early, title } = ring(lead);
    expect(early).toBe(lead);
    expect(title.includes('الآن')).toBe(lead === 0);
  });

  it('never rings inside the block before a session, and a snoozed session rings at its start', () => {
    const noon = sessions(settings({ leadMinutes: 10 }), null, [[700, 760]]).find((s) => s.id === 'noon')!;
    expect(noon.startMinutes - noon.leadMinutes).toBe(noon.alertMinutes);
    expect(noon.alertMinutes).toBeGreaterThan(760);
    const snoozed = computeSunlightSessionsWithCloud(prayers, null, settings({ leadMinutes: 10 }), 0,
      { dateKey: '2027-06-21', offsets: { morning: 5, noon: 0, evening: 0 } }, '2027-06-21').find((s) => s.id === 'morning')!;
    expect(snoozed.alertMinutes).toBe(snoozed.startMinutes);
  });
});

describe('#6 custom noon minutes stop short of a burn', () => {
  const uv = (uvIndex: number): WeatherHydrationInfo => ({
    currentTempC: 30, hourly: Array.from({ length: 24 }, (_, hour) => ({ hour, tempC: 30, uvIndex, cloudCover: 0 })),
  } as unknown as WeatherHydrationInfo);
  const noon = (skinTone: SunlightSettings['skinTone'], uvIndex: number, exposureMode: SunlightSettings['exposureMode'] = 'arms_light') => {
    const base = settings({ skinTone, exposureMode });
    const custom = { ...base, sessions: { ...base.sessions, noon: { ...base.sessions.noon, autoDuration: false, customMinutes: 30 } } };
    return sessions(custom, uv(uvIndex)).find((s) => s.id === 'noon')!.durationMinutes;
  };

  it('fair, wheat and dark skin at UV 11, and covering up never lengthens it', () => {
    expect([noon('fair', 11), noon('wheat', 11), noon('dark', 11)]).toEqual([12, 17, 24]);
    expect(noon('fair', 11, 'face_hands')).toBe(12);
    expect(noon('fair', 3)).toBe(30);
  });
});
