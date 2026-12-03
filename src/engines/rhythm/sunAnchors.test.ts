import { describe, expect, it } from 'vitest';
import { getHabitAnchorWindow } from './habitAnchors';
import { getDialMagnetMin } from './sunAnchors';
import { resolveHabitAlarmMin } from './habitSchedule';
import { buildDayTimelineModel } from './timelineBuilder';
import { checkSmartScheduleConflict } from './smartConflicts';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { resolveEmojiAccentColor } from '../../utils/emojiAccentColor';
import { sanitizeDynamicHabit } from '../../firebase/habitSanitizers';
import type { DailyRhythmPlan, DynamicHabit, HabitSunSessions, PrayerTimeItem } from '../../types/dayrhythm';

const prayer = (id: string, adhanMinutes: number) =>
  ({ id, adhanMinutes, isObligatory: id !== 'sunrise', nameAr: id }) as unknown as PrayerTimeItem;
const prayers = [
  prayer('fajr', 4 * 60 + 30), prayer('sunrise', 6 * 60), prayer('dhuhr', 12 * 60),
  prayer('asr', 15 * 60 + 15), prayer('maghrib', 18 * 60), prayer('isha', 19 * 60 + 30),
];
const plan = {
  wakeMin: 300, bedtimeMin: 1380, sunriseMin: 360, maghribMin: 1080,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false,
} as unknown as DailyRhythmPlan;
const profile = { ...DEFAULT_LIFE_PROFILE, adhanLeadMinutes: 5, prayerSilenceMinutes: 20, fajrSilenceMinutes: 30 };
// Real noon session starts exactly at Dhuhr: the trap sun-noon must avoid.
const sun: HabitSunSessions = [
  { id: 'morning', startMinutes: 375, windowEndMinutes: 435 },
  { id: 'noon', startMinutes: 720, windowEndMinutes: 900 },
  { id: 'evening', startMinutes: 1050, windowEndMinutes: 1075 },
];
const habit = (anchor: DynamicHabit['anchor']): DynamicHabit => ({
  id: 'h', title: 't', status: 'active', anchor, durationMin: 15, completedDates: [],
});
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const conflictAt = (min: number) =>
  checkSmartScheduleConflict({ time24: hhmm(min), durationMinutes: 15, prayers, plan, profile, occupiedBlocks: [] });

describe('sun anchors', () => {
  it.each(['sun-morning', 'sun-noon', 'sun-evening'] as const)('%s never hits prayer/sleep (with and without sessions)', (a) => {
    for (const s of [sun, undefined]) {
      const w = getHabitAnchorWindow(a, prayers, plan, profile, s)!;
      expect(w.end).toBeGreaterThan(w.start);
      expect(conflictAt(w.ideal).hasConflict).toBe(false);
      expect(resolveHabitAlarmMin(habit(a), '2026-01-01', prayers, plan, profile, s)).toBe(w.start);
    }
  });

  it('sun-noon starts after Dhuhr + silence even though the session starts at Dhuhr', () => {
    expect(getHabitAnchorWindow('sun-noon', prayers, plan, profile, sun)!.start).toBeGreaterThanOrEqual(720 + 20);
  });

  it('alarm start equals the sun session start (no offset); noon stays post-Dhuhr+silence', () => {
    expect(getHabitAnchorWindow('sun-morning', prayers, plan, profile, sun)!.start).toBe(375);
    expect(getHabitAnchorWindow('sun-evening', prayers, plan, profile, sun)!.start).toBe(1050);
    expect(getHabitAnchorWindow('sun-noon', prayers, plan, profile, sun)!.start).toBe(740);
  });

  it('sun-*-end anchors resolve to the exact session end (non-blocking window, dynamic)', () => {
    const ends = [['sun-morning-end', 435], ['sun-noon-end', 900], ['sun-evening-end', 1075]] as const;
    for (const [a, end] of ends) {
      const w = getHabitAnchorWindow(a, prayers, plan, profile, sun)!;
      expect(w.start).toBe(end);
      expect(w.ideal).toBe(end);
      expect(w.end).toBeGreaterThan(w.start);
      expect(resolveHabitAlarmMin(habit(a), '2026-01-01', prayers, plan, profile, sun)).toBe(end);
    }
    const shifted: HabitSunSessions = sun.map((s) => ({ ...s, windowEndMinutes: s.windowEndMinutes - 10 }));
    expect(getHabitAnchorWindow('sun-morning-end', prayers, plan, profile, shifted)!.ideal).toBe(425);
    expect(getHabitAnchorWindow('sun-morning-end', prayers, plan, profile)!.ideal).toBe(435);
  });

  it('a 30-min habit after the morning sun window is placed at its end, same as its alarm', () => {
    const h = { ...habit('sun-morning-end'), durationMin: 30 };
    const day = { ...plan, dayStartMin: 300, coreNightSleepMin: 360, weekday: 2 };
    const m = buildDayTimelineModel({ prayers, plan: day, profile, habits: [h], todayIso: '2026-12-01', weekday: 2, sunSessions: sun });
    expect(m.placedBlocks.find((p) => p.habitId === 'h')?.startMin).toBe(435);
    expect(m.unplacedBlocks).toHaveLength(0);
    expect(resolveHabitAlarmMin(h, '2026-12-01', prayers, day, profile, sun)).toBe(435);
  });

  it('sun-end windows stop at the guard before the next prayer', () => {
    expect(getHabitAnchorWindow('sun-morning-end', prayers, plan, profile, sun)!.end).toBe(715);
    expect(getHabitAnchorWindow('sun-noon-end', prayers, plan, profile, sun)!.end).toBe(910);
  });

  it('sanitizer keeps sun-end anchors', () => {
    expect(sanitizeDynamicHabit(habit('sun-evening-end')).anchor).toBe('sun-evening-end');
  });

  it('dial magnets stay >15 min from their prayer-anchor twins (visual offset only)', () => {
    const pairs = [['sun-morning', 'sunrise-light'], ['sun-noon', 'after-dhuhr'], ['sun-evening', 'pre-maghrib']] as const;
    for (const [s, p] of pairs) {
      const a = getDialMagnetMin(s, getHabitAnchorWindow(s, prayers, plan, profile, sun)!.ideal);
      const b = getHabitAnchorWindow(p, prayers, plan, profile, sun)!.ideal;
      expect(Math.abs(a - b)).toBeGreaterThan(15);
    }
  });

  it('prayer and sleep still hard-block', () => {
    expect(conflictAt(12 * 60 + 5).hasConflict).toBe(true);
    expect(conflictAt(23 * 60 + 30).hasConflict).toBe(true);
    expect(conflictAt(3 * 60).hasConflict).toBe(true);
  });

  it('sanitizer keeps sun anchors and fused description only for sun anchors', () => {
    const ok = sanitizeDynamicHabit({ ...habit('sun-noon'), fusedDescriptionAr: ' وصف ' });
    expect(ok.anchor).toBe('sun-noon');
    expect(ok.fusedDescriptionAr).toBe('وصف');
    expect(sanitizeDynamicHabit({ ...habit('duha'), fusedDescriptionAr: 'x' }).fusedDescriptionAr).toBeUndefined();
  });
});

describe('resolveEmojiAccentColor', () => {
  it('matches the native table', () => {
    expect(resolveEmojiAccentColor('🌅')).toBe('#F59E0B');
    expect(resolveEmojiAccentColor('☀️')).toBe('#F59E0B');
    expect(resolveEmojiAccentColor('🌇')).toBe('#F97316');
    expect(resolveEmojiAccentColor('🕌')).toBe('#10B981');
    expect(resolveEmojiAccentColor('🐸')).toBe('#38BDF8');
    expect(resolveEmojiAccentColor('')).toBe('#38BDF8');
  });
});
