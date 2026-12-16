import { describe, it, expect } from 'vitest';
import { checkSmartScheduleConflict } from './smartConflicts';
import { buildLockedIntervalsAndBlocks } from './timelineIntervals';
import { addDaysToIso, buildDayContext } from './dayContext';
import { DEFAULT_LIFE_PROFILE } from './constants';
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

describe('night sleep uses the timeline two slices', () => {
  const sleepWarned = (over: Partial<DailyRhythmPlan>, time24: string) =>
    checkSmartScheduleConflict({
      time24, durationMinutes: 10, prayers, plan: { ...plan, ...over }, profile, occupiedBlocks: [],
    }).warnings.some((w) => w.includes('النوم'));

  it('does not mix two nights when bed is past midnight', () => {
    const late = { bedtimeMin: 118, bedtimeAbsMin: 1558, previousBedtimeAbsMin: 1553, dayStartMin: 113, wakeMin: 118 };
    expect(sleepWarned(late, '12:00')).toBe(false);
    const early = { bedtimeMin: 102, bedtimeAbsMin: 1542, previousBedtimeAbsMin: 1437, dayStartMin: 107, wakeMin: 102 };
    expect(sleepWarned(early, '01:00')).toBe(true);
  });

  const city = (id: string, lat: number, lng: number, tzOffsetHours: number, timeZone: string) =>
    ({ id, nameAr: id, nameEn: id, lat, lng, tzOffsetHours, timeZone });
  const mansoura = city('mansoura', 31.0409, 31.3785, 2, 'Africa/Cairo');
  const real = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [1, 4] };

  it('leaves an oral medication at Suhoor unflagged for sleep on a fasting day', () => {
    const day = buildDayContext({ iso: '2026-01-01', location: mansoura, timeZone: 'Africa/Cairo', profile: real });
    expect(day.plan.isFastingToday).toBe(true);
    const res = checkSmartScheduleConflict({
      time24: '04:40', durationMinutes: 10, dateIso: '2026-01-01', isOralMedication: true,
      prayers: day.prayers, plan: day.plan, profile: real, occupiedBlocks: [],
    });
    expect(res.warnings.filter((w) => w.includes('النوم'))).toEqual([]);
  });

  it('matches the sleep walls on every 5-min slot, five cities, one day a month', () => {
    const cities = [
      mansoura, city('london', 51.5074, -0.1278, 0, 'Europe/London'),
      city('newyork', 40.7128, -74.006, -5, 'America/New_York'), city('stockholm', 59.3293, 18.0686, 1, 'Europe/Stockholm'),
      city('sydney', -33.8688, 151.2093, 10, 'Australia/Sydney'),
    ];
    const out: string[] = [];
    for (const location of cities) {
      for (let iso = '2026-01-16'; iso <= '2026-12-31'; iso = addDaysToIso(iso, 30)) {
        const day = buildDayContext({ iso, location, timeZone: location.timeZone, profile: real });
        const walls = buildLockedIntervalsAndBlocks(day.prayers, day.plan, real, day.plan.weekday)
          .collisionIntervals.filter((i) => i.kind === 'sleep');
        for (let at = 0; at < 1440; at += 5) {
          const time24 = `${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`;
          const warned = checkSmartScheduleConflict({
            time24, durationMinutes: 10, prayers: day.prayers, plan: day.plan, profile: real, occupiedBlocks: [],
          }).warnings.some((w) => w.includes('النوم'));
          const walled = walls.some((w) => [0, 1440].some((shift) => at - shift < w.endMin && at + 10 - shift > w.startMin));
          if (warned !== walled) out.push(`${location.id} ${iso} ${time24}`);
        }
      }
    }
    expect(out).toEqual([]);
  }, 60_000);
});
