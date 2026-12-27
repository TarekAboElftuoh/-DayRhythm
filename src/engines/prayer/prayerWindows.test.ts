import { describe, expect, it } from 'vitest';
import {
  PRAYER_DURATION_RANGES,
  resolvePrayerWindow,
  resolvePrayerWindows,
  sanitizePrayerDurations,
  weekdayOfIso,
  type PrayerDurationKey,
} from './prayerWindows';

const KEYS = Object.keys(PRAYER_DURATION_RANGES) as PrayerDurationKey[];
const all = (n: number) => Object.fromEntries(KEYS.map((k) => [k, n])) as Record<PrayerDurationKey, number>;

const prayers = [
  { id: 'fajr' as const, adhanMinutes: 300, isObligatory: true },
  { id: 'sunrise' as const, adhanMinutes: 390, isObligatory: false },
  { id: 'dhuhr' as const, adhanMinutes: 720, isObligatory: true },
  { id: 'maghrib' as const, adhanMinutes: 1080, isObligatory: true },
  { id: 'isha' as const, adhanMinutes: 1095, isObligatory: true },
];

describe('prayerWindows', () => {
  it('uses the documented bounds and defaults', () => {
    expect(PRAYER_DURATION_RANGES.fajr).toEqual({ def: 40, min: 30, max: 50 });
    for (const k of ['dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      expect(PRAYER_DURATION_RANGES[k]).toEqual({ def: 20, min: 20, max: 30 });
    }
    expect(PRAYER_DURATION_RANGES.jumuah).toEqual({ def: 50, min: 40, max: 60 });
  });

  it('clamps every prayer to its range and replaces non-finite values', () => {
    const low = sanitizePrayerDurations({ prayerDurations: all(0) });
    const high = sanitizePrayerDurations({ prayerDurations: all(999) });
    const bad = sanitizePrayerDurations({ prayerDurations: all(Number.NaN) });
    for (const k of KEYS) {
      expect(low[k]).toBe(PRAYER_DURATION_RANGES[k].min);
      expect(high[k]).toBe(PRAYER_DURATION_RANGES[k].max);
      expect(bad[k]).toBe(PRAYER_DURATION_RANGES[k].def);
    }
  });

  it('prefers stored durations over the legacy fields', () => {
    const d = sanitizePrayerDurations({ prayerDurations: all(45), prayerSilenceMinutes: 25, fajrSilenceMinutes: 32 });
    expect(d.fajr).toBe(45);
    expect(d.dhuhr).toBe(30);
  });

  it('auto-detects Friday and applies Jumuah to Dhuhr only then', () => {
    expect(weekdayOfIso('2026-12-04')).toBe(5);
    const dhuhrEnd = (weekday: number | undefined) =>
      resolvePrayerWindows(prayers, undefined, weekday).find((w) => w.prayer.id === 'dhuhr')?.durationMin;
    expect(dhuhrEnd(weekdayOfIso('2026-12-04'))).toBe(50);
    expect(dhuhrEnd(weekdayOfIso('2026-12-03'))).toBe(20);
  });

  it('caps a window at the next Adhan', () => {
    const maghrib = resolvePrayerWindows(prayers, undefined, 1).find((w) => w.prayer.id === 'maghrib');
    expect(maghrib).toMatchObject({ startMin: 1080, endMin: 1095, durationMin: 15 });
    expect(resolvePrayerWindow(prayers[3], undefined, false).endMin).toBe(1100);
  });

  it('never moves or mutates the Adhan', () => {
    const input = structuredClone(prayers);
    const windows = resolvePrayerWindows(input, { prayerDurations: all(999) }, 5);
    expect(input).toEqual(prayers);
    for (const w of windows) expect(w.startMin).toBe(w.prayer.adhanMinutes);
  });
});
