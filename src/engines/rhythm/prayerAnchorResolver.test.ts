import { describe, expect, it } from 'vitest';
import type { PrayerAnchor, PrayerAnchorRef } from '../../types/rhythm/waveOne';
import {
  clampPrayerAnchorOffset,
  formatPrayerAnchorAr,
  isPrayerAnchorRef,
  normalizePrayerAnchor,
  resolvePrayerAnchorMinutes,
  resolvePrayerAnchorTime24,
  samePrayerAnchor,
  type PrayerAnchorContext,
} from './prayerAnchorResolver';
import { prayers, profile } from './magnetFixtures.test-helpers';

const ctx: PrayerAnchorContext = { prayers, profile, weekday: 2 };

describe('resolvePrayerAnchorMinutes — all 5 prayers before/after', () => {
  // Fixture adhan / window-end (fajr 40m, others 20m):
  const cases: Array<[PrayerAnchorRef, number, number]> = [
    ['fajr', 270, 310],
    ['dhuhr', 720, 740],
    ['asr', 915, 935],
    ['maghrib', 1080, 1100],
    ['isha', 1170, 1190],
  ];

  it.each(cases)('%s resolves before (adhan - offset) and after (window end + offset)', (ref, adhan, end) => {
    expect(resolvePrayerAnchorMinutes({ ref, edge: 'before', offsetMin: 15 }, ctx)).toBe(adhan - 15);
    expect(resolvePrayerAnchorMinutes({ ref, edge: 'after', offsetMin: 0 }, ctx)).toBe(end);
    expect(resolvePrayerAnchorMinutes({ ref, edge: 'after', offsetMin: 20 }, ctx)).toBe(end + 20);
  });

  it('uses Jumuah duration on Fridays (weekday 5) for after-dhuhr anchors', () => {
    const fridayCtx: PrayerAnchorContext = { prayers, profile, weekday: 5 };
    // dhuhr adhan 720 + jumuah 50 = 770; +15 = 785
    expect(resolvePrayerAnchorMinutes({ ref: 'dhuhr', edge: 'after', offsetMin: 15 }, fridayCtx)).toBe(785);
    expect(resolvePrayerAnchorTime24({ ref: 'dhuhr', edge: 'after', offsetMin: 15 }, fridayCtx)).toBe('13:05');
  });

  it('never lands inside the prayer window when rounding after-prayer on off-grid adhan', () => {
    const offGrid = prayers.map((p) => (p.id === 'fajr' ? { ...p, adhanMinutes: 272 } : p));
    // window end = 312; offset 0 snaps up to 315, never 310
    expect(resolvePrayerAnchorMinutes({ ref: 'fajr', edge: 'after', offsetMin: 0 }, { prayers: offGrid, profile, weekday: 2 })).toBe(315);
  });
});

describe('boundary clamping & offset sanitization', () => {
  it('clamps below 00:00 and above 23:55 by default', () => {
    const earlyFajr = prayers.map((p) => (p.id === 'fajr' ? { ...p, adhanMinutes: 10 } : p));
    expect(resolvePrayerAnchorMinutes({ ref: 'fajr', edge: 'before', offsetMin: 30 }, { prayers: earlyFajr, profile })).toBe(0);

    const lateIsha = prayers.map((p) => (p.id === 'isha' ? { ...p, adhanMinutes: 1410 } : p));
    expect(resolvePrayerAnchorMinutes({ ref: 'isha', edge: 'after', offsetMin: 60 }, { prayers: lateIsha, profile })).toBe(1435);
  });

  it('supports wrap boundary mode for overnight medication parity', () => {
    const earlyFajr = prayers.map((p) => (p.id === 'fajr' ? { ...p, adhanMinutes: 10 } : p));
    expect(resolvePrayerAnchorMinutes({ ref: 'fajr', edge: 'before', offsetMin: 30 }, { prayers: earlyFajr, profile }, { boundary: 'wrap' })).toBe(1420);
  });

  it('clamps offsets into 0..120 and rejects invalid inputs', () => {
    expect(clampPrayerAnchorOffset(-15)).toBe(0);
    expect(clampPrayerAnchorOffset(300)).toBe(120);
    expect(clampPrayerAnchorOffset(Number.NaN)).toBe(0);
    expect(isPrayerAnchorRef('sunrise')).toBe(false);
    expect(isPrayerAnchorRef('maghrib')).toBe(true);
    expect(normalizePrayerAnchor({ ref: 'asr', edge: 'after', offsetMin: 180 })).toEqual({ ref: 'asr', edge: 'after', offsetMin: 120 });
    expect(resolvePrayerAnchorMinutes({ ref: 'asr', edge: 'after', offsetMin: 10 }, { prayers: [], profile })).toBeNull();
  });
});

describe('HARD INVARIANT: read-only on adhanMinutes & prayerDurations', () => {
  it('never mutates frozen prayers array, adhanMinutes, or profile.prayerDurations', () => {
    const frozenPrayers = Object.freeze(prayers.map((p) => Object.freeze({ ...p })));
    const frozenProfile = Object.freeze({
      ...profile,
      prayerDurations: Object.freeze({ fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 }),
    });
    const snap = JSON.stringify({ frozenPrayers, frozenProfile });

    for (const ref of ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] as const) {
      resolvePrayerAnchorMinutes({ ref, edge: 'before', offsetMin: 15 }, { prayers: frozenPrayers, profile: frozenProfile, weekday: 5 });
      resolvePrayerAnchorMinutes({ ref, edge: 'after', offsetMin: 20 }, { prayers: frozenPrayers, profile: frozenProfile, weekday: 5 });
    }
    expect(JSON.stringify({ frozenPrayers, frozenProfile })).toBe(snap);
  });
});

describe('formatting & equality', () => {
  it('formats concise RTL Arabic labels and compares anchors structurally', () => {
    const a: PrayerAnchor = { ref: 'fajr', edge: 'after', offsetMin: 20 };
    const b: PrayerAnchor = { ref: 'maghrib', edge: 'before', offsetMin: 0 };
    expect(formatPrayerAnchorAr(a)).toBe('بعد الفجر بـ 20 د');
    expect(formatPrayerAnchorAr(b)).toBe('قبل المغرب');
    expect(samePrayerAnchor(a, { ref: 'fajr', edge: 'after', offsetMin: 20 })).toBe(true);
    expect(samePrayerAnchor(a, b)).toBe(false);
    expect(samePrayerAnchor(null, undefined)).toBe(true);
  });
});
