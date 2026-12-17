import { describe, it, expect } from 'vitest';
import { checkSmartScheduleConflict } from './smartConflicts';
import { buildLockedIntervalsAndBlocks } from './timelineIntervals';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { buildDayContext } from './dayContext';
import { getTimeZoneUtcOffsetHours } from '../prayerEngine';
import type { DailyRhythmPlan, GeoLocation, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';

// Dhuhr at 12:00 with a 20-min window after adhan → blocked [11:55, 12:20).
const prayers = [
  { id: 'dhuhr', nameAr: 'الظهر', adhanMinutes: 720, isObligatory: true },
] as unknown as PrayerTimeItem[];

// Sleep 23:00 → 05:00 (crosses midnight).
const plan = {
  bedtimeMin: 1380,
  wakeMin: 300,
  qailulahStartMin: null,
  qailulahDurationMin: 0,
  isFastingToday: false,
} as unknown as DailyRhythmPlan;

const profile = {
  adhanLeadMinutes: 0,
  prayerDurations: { fajr: 40, dhuhr: 20, asr: 20, maghrib: 20, isha: 20, jumuah: 50 },
  fastingDays: [],
  currentTimeZone: 'UTC',
} as unknown as LifeProfile;

const check = (time24: string, durationMinutes: number, occupiedBlocks: ScheduleBlock[] = []) =>
  checkSmartScheduleConflict({ time24, durationMinutes, prayers, plan, profile, occupiedBlocks });

const block = (startMin: number, durationMin: number): ScheduleBlock =>
  ({ id: `b-${startMin}`, startMin, durationMin, categoryAr: 'عمل', emojiPair: '💼' }) as unknown as ScheduleBlock;

describe('checkSmartScheduleConflict', () => {
  describe('obligatory prayer window', () => {
    it('ending exactly at the 5-min guard before the adhan is not a conflict', () => {
      // 11:40 + 15 min = 11:55 exactly.
      expect(check('11:40', 15).hasConflict).toBe(false);
    });

    it('running into the guard conflicts, matching the timeline lock', () => {
      expect(check('11:45', 15).hasConflict).toBe(true);
      const { collisionIntervals } = buildLockedIntervalsAndBlocks(prayers, { ...plan, coreNightSleepMin: 360 } as DailyRhythmPlan, profile, 2);
      expect(collisionIntervals.find((i) => i.kind === 'prayer')?.startMin).toBe(715);
    });

    it('a longer adhan lead widens the guard', () => {
      const wide = { ...profile, adhanLeadMinutes: 15 } as LifeProfile;
      const at = (time24: string) =>
        checkSmartScheduleConflict({ time24, durationMinutes: 15, prayers, plan, profile: wide, occupiedBlocks: [] }).hasConflict;
      expect(at('11:30')).toBe(false);
      expect(at('11:35')).toBe(true);
    });

    it('starting exactly at the end of the silence window is not a conflict', () => {
      // 12:20 is the first minute after the 20-min window.
      expect(check('12:20', 15).hasConflict).toBe(false);
    });

    it('a one-minute overlap into the prayer window is detected', () => {
      const res = check('11:50', 11);
      expect(res.hasConflict).toBe(true);
      expect(res.warnings.some((w) => w.includes('الظهر'))).toBe(true);
    });
  });

  describe('night sleep window', () => {
    it('ending exactly at bedtime is not a conflict', () => {
      // 22:45 + 15 = 23:00.
      expect(check('22:45', 15).hasConflict).toBe(false);
    });

    it('starting exactly at wake time is not a conflict', () => {
      expect(check('05:00', 10).hasConflict).toBe(false);
    });

    it('an event inside the overnight window is detected', () => {
      const res = check('23:30', 15);
      expect(res.hasConflict).toBe(true);
      expect(res.warnings.some((w) => w.includes('النوم'))).toBe(true);
    });
  });

  describe('existing schedule blocks', () => {
    const occupied = [block(600, 30)]; // 10:00 – 10:30

    it('an event starting exactly when a block ends is not a conflict', () => {
      expect(check('10:30', 15, occupied).hasConflict).toBe(false);
    });

    it('an event ending exactly when a block starts is not a conflict', () => {
      // 09:45 + 15 = 10:00.
      expect(check('09:45', 15, occupied).hasConflict).toBe(false);
    });

    it('an event overlapping a block is detected', () => {
      const res = check('10:20', 15, occupied);
      expect(res.hasConflict).toBe(true);
      expect(res.warnings.some((w) => w.includes('عمل'))).toBe(true);
    });
  });

  describe('two sleep slices & wrapped prayers (global real-day contexts)', () => {
    const loc = (id: string, lat: number, lng: number, timeZone: string): GeoLocation => ({
      id, nameAr: id, nameEn: id, lat, lng, timeZone, tzOffsetHours: getTimeZoneUtcOffsetHours(timeZone),
    });
    const LONDON = loc('london', 51.5074, -0.1278, 'Europe/London');
    const MANSOURA = loc('mansoura', 31.0409, 31.3785, 'Africa/Cairo');

    it('London 2026-05-17 01:25 event has no sleep warning; 2026-05-16 01:00 has sleep warning', () => {
      const may17 = buildDayContext({ iso: '2026-05-17', location: LONDON, timeZone: LONDON.timeZone!, profile: DEFAULT_LIFE_PROFILE });
      const res17 = checkSmartScheduleConflict({
        time24: '01:25', durationMinutes: 15, dateIso: may17.iso,
        prayers: may17.prayers, plan: may17.plan, profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [],
      });
      expect(res17.warnings.some((w) => w.includes('النوم'))).toBe(false);

      const may16 = buildDayContext({ iso: '2026-05-16', location: LONDON, timeZone: LONDON.timeZone!, profile: DEFAULT_LIFE_PROFILE });
      const res16 = checkSmartScheduleConflict({
        time24: '01:00', durationMinutes: 15, dateIso: may16.iso,
        prayers: may16.prayers, plan: may16.plan, profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [],
      });
      expect(res16.warnings.some((w) => w.includes('النوم'))).toBe(true);
    });

    it('London 2026-05-19 00:00 triggers wrapped Isha warning', () => {
      const may19 = buildDayContext({ iso: '2026-05-19', location: LONDON, timeZone: LONDON.timeZone!, profile: DEFAULT_LIFE_PROFILE });
      const res = checkSmartScheduleConflict({
        time24: '00:00', durationMinutes: 15, dateIso: may19.iso,
        prayers: may19.prayers, plan: may19.plan, profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [],
      });
      expect(res.hasConflict).toBe(true);
      expect(res.warnings.some((w) => w.includes('العشاء'))).toBe(true);
    });

    it('Mansoura fasting 04:40 oral med has no sleep warning (Suhoor & post-Fajr rest stay out per D6)', () => {
      const fastProfile = { ...DEFAULT_LIFE_PROFILE, fastingDays: [4] };
      const ctx = buildDayContext({ iso: '2026-01-01', location: MANSOURA, timeZone: MANSOURA.timeZone!, profile: fastProfile });
      const res = checkSmartScheduleConflict({
        time24: '04:40', durationMinutes: 0, dateIso: ctx.iso, isOralMedication: true,
        prayers: ctx.prayers, plan: ctx.plan, profile: fastProfile, occupiedBlocks: [],
      });
      expect(res.warnings.some((w) => w.includes('النوم'))).toBe(false);
    });
  });
});
