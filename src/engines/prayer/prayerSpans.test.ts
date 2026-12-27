import { describe, expect, it } from 'vitest';
import type { PrayerTimeItem } from '../../types/dayrhythm';
import { normalizeLead, prayerPreBuffer } from './prayerGuard';
import { foldSpan, prayerSpans, shownGuardFrom } from './prayerSpans';

const makePrayer = (
  id: PrayerTimeItem['id'],
  nameAr: string,
  adhanMinutes: number,
  lead = 0
): PrayerTimeItem => ({
  id,
  nameAr,
  nameEn: id,
  adhanMinutes,
  alarmMinutes: (adhanMinutes - lead + 1440) % 1440,
  isObligatory: id !== 'sunrise',
  emojiPair: '🕌',
});

describe('prayerGuard normalizeLead & prayerPreBuffer', () => {
  it('clamps, rounds, and sanitizes lead values', () => {
    expect(normalizeLead(-3)).toBe(0);
    expect(normalizeLead(0)).toBe(0);
    expect(normalizeLead(4.6)).toBe(5);
    expect(normalizeLead(31)).toBe(30);
    expect(normalizeLead(Number.NaN)).toBe(0);
    expect(normalizeLead(undefined)).toBe(0);
  });

  it('keeps the 5-minute internal guard floor for all UI leads 0..30', () => {
    expect(prayerPreBuffer(undefined)).toBe(5);
    expect(prayerPreBuffer({ adhanLeadMinutes: 0 })).toBe(5);
    expect(prayerPreBuffer({ adhanLeadMinutes: 4 })).toBe(5);
    expect(prayerPreBuffer({ adhanLeadMinutes: 5 })).toBe(5);
    expect(prayerPreBuffer({ adhanLeadMinutes: 15 })).toBe(15);
    expect(prayerPreBuffer({ adhanLeadMinutes: 30 })).toBe(30);
    expect(prayerPreBuffer({ adhanLeadMinutes: 45 })).toBe(30);
  });
});

describe('foldSpan', () => {
  it('folds a span spilling past midnight into two pieces', () => {
    expect(foldSpan(1406, 1441)).toEqual([
      [0, 1],
      [1406, 1440],
    ]);
  });

  it('folds a post-midnight Isha with 30-min guard across midnight', () => {
    // Equivalent to [-20, 30] / [1420, 1470]
    expect(foldSpan(-20, 30)).toEqual([
      [0, 30],
      [1420, 1440],
    ]);
    expect(foldSpan(1420, 1470)).toEqual([
      [0, 30],
      [1420, 1440],
    ]);
  });

  it('returns a single piece for normal in-day spans', () => {
    expect(foldSpan(289, 334)).toEqual([[289, 334]]);
  });
});

describe('shownGuardFrom', () => {
  it('trims Fajr guard completely when Suhoor runs up to Fajr Adhan', () => {
    expect(shownGuardFrom({ guardFrom: 289, adhan: 294 }, [[249, 294]])).toBe(294);
  });

  it('trims Fajr 30-min guard only up to the end of the sleep tail', () => {
    expect(shownGuardFrom({ guardFrom: 264, adhan: 294 }, [[0, 279]])).toBe(279);
  });

  it('leaves guard untouched when no rest span overlaps it', () => {
    expect(shownGuardFrom({ guardFrom: 715, adhan: 720 }, [[0, 300], [800, 830]])).toBe(715);
  });
});

describe('prayerSpans', () => {
  it('resolves obligatory spans with guardFrom, adhan, end, alarm, and post-midnight Isha', () => {
    const prayers = [
      makePrayer('fajr', 'الفجر', 294, 15),
      makePrayer('sunrise', 'الشروق', 380, 0),
      makePrayer('dhuhr', 'الظهر', 720, 15),
      makePrayer('asr', 'العصر', 930, 15),
      makePrayer('maghrib', 'المغرب', 1290, 15),
      makePrayer('isha', 'العشاء', 10, 15),
    ];

    const spans = prayerSpans(prayers, { adhanLeadMinutes: 15 }, 5);
    expect(spans.map((s) => s.id)).toEqual(['fajr', 'dhuhr', 'asr', 'maghrib', 'isha']);

    const fajr = spans[0];
    expect(fajr).toEqual({
      id: 'fajr',
      nameAr: 'الفجر',
      adhan: 294,
      guardFrom: 279,
      end: 334,
      alarm: 279,
      afterAdhanMin: 40,
    });

    // Friday Dhuhr uses Jumu'ah duration (default 50 min)
    const dhuhr = spans[1];
    expect(dhuhr.afterAdhanMin).toBe(50);
    expect(dhuhr.end).toBe(770);

    // Post-midnight Isha lives on 1440+ linear axis
    const isha = spans[4];
    expect(isha.adhan).toBe(1450);
    expect(isha.guardFrom).toBe(1435);
    expect(isha.end).toBe(1470);
    expect(isha.alarm).toBe(1435);
  });
});
