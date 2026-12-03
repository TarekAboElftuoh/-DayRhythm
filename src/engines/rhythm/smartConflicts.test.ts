import { describe, it, expect } from 'vitest';
import { checkSmartScheduleConflict } from './smartConflicts';
import { buildLockedIntervalsAndBlocks } from './timelineIntervals';
import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';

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
});
