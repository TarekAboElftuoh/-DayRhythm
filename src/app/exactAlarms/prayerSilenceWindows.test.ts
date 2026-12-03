import { describe, expect, it, vi } from 'vitest';
import type { PrayerTimeItem } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../engines/rhythm/constants';

const DAY_MS = Date.UTC(2026, 0, 1);
vi.mock('../../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1) }));

import { buildPrayerSilenceWindows, buildSleepSilenceWindows } from './prayerSilenceWindows';

const at = (min: number) => DAY_MS + min * 60_000;
const prayer = (id: string, adhanMinutes: number, isObligatory = true) =>
  ({ id, adhanMinutes, isObligatory }) as unknown as PrayerTimeItem;
const build = (over: { profile?: object; overrideUntilMs?: number } = {}) =>
  buildPrayerSilenceWindows({
    activeTimeZone: 'UTC',
    todayCairoIso: '2026-01-01',
    lifeProfile: { ...DEFAULT_LIFE_PROFILE, ...over.profile },
    prayers: [prayer('sunrise', 360, false), prayer('asr', 915)],
    sanctuaryOverrideUntilMs: over.overrideUntilMs ?? 0,
  });

describe('buildPrayerSilenceWindows', () => {
  it('covers obligatory prayers from the Adhan for their duration', () => {
    expect(build()).toEqual([{ startMs: at(915), endMs: at(935) }]);
  });

  it('applies the one-time duration only on its own day', () => {
    const today = { oneTimeSilenceDateKey: '2026-01-01', oneTimeSilenceMinutes: 45 };
    expect(build({ profile: today })[0].endMs).toBe(at(960));
    expect(build({ profile: { ...today, oneTimeSilenceDateKey: '2025-12-31' } })[0].endMs).toBe(at(935));
  });

  it('clips or drops windows covered by a sanctuary override', () => {
    expect(build({ overrideUntilMs: at(920) })).toEqual([{ startMs: at(920), endMs: at(935) }]);
    expect(build({ overrideUntilMs: at(935) })).toEqual([]);
  });
});

describe('buildSleepSilenceWindows', () => {
  const sleep = (bedtimeMin: number, wakeMin: number, sanctuaryOverrideUntilMs = 0) =>
    buildSleepSilenceWindows({
      activeTimeZone: 'UTC',
      dailyRhythmPlan: { bedtimeMin, wakeMin } as never,
      sanctuaryOverrideUntilMs,
    });

  it("covers the night in progress, tonight and tomorrow night", () => {
    // Now is 00:00, inside the 23:00 → 05:00 night.
    expect(sleep(1380, 300)).toEqual([
      { startMs: at(-60), endMs: at(300) },
      { startMs: at(1380), endMs: at(1740) },
      { startMs: at(2820), endMs: at(3180) },
    ]);
  });

  it('honours an override and ignores an empty or implausible night', () => {
    expect(sleep(1380, 300, at(300))[0]).toEqual({ startMs: at(1380), endMs: at(1740) });
    expect(sleep(300, 300)).toEqual([]);
    expect(sleep(0, 960)).toEqual([]);
  });
});
