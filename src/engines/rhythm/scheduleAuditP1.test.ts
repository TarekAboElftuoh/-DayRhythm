/** Audit P1-5, P1-6, P1-7, P1-10, P1-11. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import { calculateEgyptianPrayerTimes, HOME_LOCATION } from '../prayerEngine';
import { planCascadeReplan } from './cascadeReplan';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { computeDailyRhythmPlan } from './dailyPlan';
import { computeFreeWindows } from './freeWindows';
import { isBackgroundPlacedItem } from './occupiedSchedule';
import { sleepContextFor } from './sleepContext';
import { checkSmartScheduleConflict } from './smartConflicts';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from './timelineTypes';

const profile = (over: Partial<LifeProfile> = {}): LifeProfile => ({ ...DEFAULT_LIFE_PROFILE, ...over });
const prayersOn = (iso: string) => calculateEgyptianPrayerTimes(HOME_LOCATION, new Date(`${iso}T12:00:00Z`), 15);
const planFor = (iso: string, p: LifeProfile, extra: object = {}): DailyRhythmPlan => {
  const weekday = new Date(`${iso}T12:00:00Z`).getUTCDay();
  return computeDailyRhythmPlan(p, prayersOn(iso), {
    todayIso: iso, todayWeekday: weekday, tomorrowWeekday: (weekday + 1) % 7, timeZone: 'Africa/Cairo',
    fastingOverride: 'auto', ...extra,
  });
};

it('P1-5: the sleep context keeps last evening’s events after midnight', () => {
  const calendarEvents = [{ start: '2026-06-16T20:00:00+03:00', end: '2026-06-16T23:50:00+03:00' }];
  const context = sleepContextFor({
    location: HOME_LOCATION, todayIso: '2026-06-17', timeZone: 'Africa/Cairo', adhanLeadMinutes: 15, calendarEvents,
  });
  expect(context.yesterdayExtraBusy).toEqual([[1200, 1429]]);
  // The plan after midnight must account for that evening, not recalculate the night as free.
  const rest = (plan: DailyRhythmPlan) => [plan.postFajrDurationMin, plan.qailulahDurationMin, plan.bedtimeMin];
  const { yesterdayExtraBusy, ...without } = context;
  expect(rest(planFor('2026-06-17', profile(), context))).toEqual([285, 0, 1430]);
  expect(rest(planFor('2026-06-17', profile(), without))).toEqual([25, 95, 1322]);
});

it('P1-6: night-shift hours are never free time', () => {
  // Works Thursday only, 16:00 to 00:30.
  const p = profile({ workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays: [4] });
  const free = (iso: string) => computeFreeWindows({ prayers: prayersOn(iso), plan: planFor(iso, p), profile: p, todayIso: iso });
  const overlaps = (iso: string, from: number, to: number) => free(iso).some((w) => w.startMin < to && w.endMin > from);
  expect(overlaps('2026-12-31', 960, 1440)).toBe(false);
  expect(overlaps('2027-01-01', 0, 30)).toBe(false);
});

describe('P1-7: a real appointment stays busy whatever word its title carries', () => {
  const event = (title: string, over: Partial<DayTimelinePlacedItem> = {}) => ({
    id: 'placed_blk_1', kind: 'event', sourceId: 'gcal_primary_1', title, emoji: '📅', googleEventId: 'g1', ...over,
  }) as DayTimelinePlacedItem;

  it.each(['علاج طبيعي', 'مقابلة شروق'])('%s', (title) => expect(isBackgroundPlacedItem(event(title))).toBe(false));

  it('still treats app-made reminders as background', () => {
    expect(isBackgroundPlacedItem(event('دواء الضغط', { emoji: '💊' }))).toBe(true);
    expect(isBackgroundPlacedItem(event('💊 دواء الضغط'))).toBe(true);
    expect(isBackgroundPlacedItem(event('علاج', { googleEventId: undefined, sourceId: 'x' }))).toBe(true);
  });
});

describe('P1-10: a conflict suggestion is never in the past', () => {
  afterEach(() => vi.useRealTimers());

  it('suggests a time from now on when the date is today', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-31T15:50:00Z') }); // 17:50 in Cairo
    const iso = '2026-12-31';
    const p = profile({ currentTimeZone: 'Africa/Cairo' });
    const busy = [{ id: 'm', startMin: 1080, durationMin: 60, categoryAr: 'اجتماع', emojiPair: '📅' }];
    const result = checkSmartScheduleConflict({
      time24: '18:00', durationMinutes: 30, dateIso: iso, prayers: prayersOn(iso), plan: planFor(iso, p), profile: p,
      occupiedBlocks: busy as never,
    });
    expect(result.hasConflict).toBe(true);
    const [h, m] = (result.suggestedTime24 ?? '').split(':').map(Number);
    expect(h * 60 + m).toBeGreaterThanOrEqual(1070);
  });

  it('keeps a recurring dose time near the asked hour, however late the form is opened', () => {
    vi.useFakeTimers({ now: Date.parse('2026-12-31T21:00:00Z') }); // 23:00 in Cairo
    const iso = '2026-12-31';
    const p = profile({ currentTimeZone: 'Africa/Cairo' });
    const busy = [{ id: 'm', startMin: 600, durationMin: 60, categoryAr: 'اجتماع', emojiPair: '📅' }];
    const result = checkSmartScheduleConflict({
      time24: '10:00', durationMinutes: 15, dateIso: iso, daysOfWeek: [], isOralMedication: true,
      prayers: prayersOn(iso), plan: planFor(iso, p), profile: p, occupiedBlocks: busy as never,
    });
    expect(result.hasConflict).toBe(true);
    const [h, m] = (result.suggestedTime24 ?? '').split(':').map(Number);
    expect(Math.abs(h * 60 + m - 600)).toBeLessThanOrEqual(90);
  });
});

describe('P1-11: a cascade keeps the real length of an off-grid task', () => {
  const task = (id: string, startMin: number, durationMin: number): DayTimelinePlacedItem => ({
    id: `placed_task_${id}`, kind: 'task', sourceId: id, dayTaskId: id, title: id, emoji: '📝',
    startMin, endMin: startMin + durationMin, durationMin, completed: false, energyCategory: 'light',
  });
  const run = (lockedBlocks: DayTimelineLockedBlock[]) =>
    planCascadeReplan({ placedBlocks: [task('a', 600, 22), task('b', 625, 30)], lockedBlocks, nowMin: 600, todayIso: '2026-12-31' });

  it('does not overlap the next task', () => {
    const [a, b] = run([]).moves;
    expect(b.nextStartMin).toBeGreaterThanOrEqual(a.nextStartMin + 22);
  });

  it('does not end inside a prayer window', () => {
    const prayer: DayTimelineLockedBlock = {
      id: 'p', kind: 'prayer', titleAr: 'صلاة', emoji: '🕌', startMin: 636, endMin: 660, durationMin: 24, isLocked: true,
    };
    const [a] = run([prayer]).moves;
    expect(a.nextStartMin >= 660 || a.nextStartMin + 22 <= 636).toBe(true);
  });
});
