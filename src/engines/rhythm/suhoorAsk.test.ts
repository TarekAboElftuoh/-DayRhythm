import { addDaysToIso, buildDayContext } from './dayContext';
import { buildDayTimelineModel } from './timelineBuilder';
import { beforeAll, describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { DailyRhythmPlan, DynamicHabit, GeoLocation } from '../../types/dayrhythm';
import { HabitYearNote, SuhoorAsk } from '../../components/habits/SuhoorAsk';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { applyHabitActions } from '../../app/applyHabitActions';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { resolvePinnedSlots } from './habitPriority';
import { checkHabitYear, habitSaveBlockReason, type YearCheckEnv } from './habitYearCheck';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';

const fasting = { ...plan, isFastingToday: true, dayStartMin: 180, todaySuhoorStartMin: 180 } as DailyRhythmPlan;
const habit = (extra: Partial<DynamicHabit>): DynamicHabit => ({
  id: 'h', title: 'h', status: 'active', anchor: 'after-wake', durationMin: 10, completedDates: [], magnet: { period: 'wake', edge: 'after' }, ...extra,
});
const slot = (h: DynamicHabit) => resolvePinnedSlots({ habits: [h], todayIso: ISO, weekday: 2, prayers, plan: fasting, profile }).get('h');

const sherbin: GeoLocation = { id: 'sherbin', nameAr: 'شربين', nameEn: 'Sherbin', lat: 31.1964, lng: 31.5206, tzOffsetHours: 2, timeZone: 'Africa/Cairo' };
const env: YearCheckEnv = {
  todayIso: '2027-01-01', timeZone: 'Africa/Cairo', homeLocation: sherbin,
  profile: { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [1, 4] },
};

describe('Suhoor prompt', () => {
  it('without a policy the habit is not placed in Suhoor and says why', () => {
    expect(slot(habit({}))?.blocked).toMatchObject({ kind: 'suhoor', reasonAr: expect.stringContaining('السحور') });
  });

  it('"allow" places it in Suhoor, never inside Fajr; "skip-fasting" drops it on fasting days', () => {
    expect(slot(habit({ suhoorPolicy: 'allow' }))).toMatchObject({ startMin: 180, blocked: null });
    expect(slot(habit({ suhoorPolicy: 'allow', durationMin: 120 }))).toMatchObject({ startMin: 180, endMin: 265, blocked: null });
    expect(slot(habit({ suhoorPolicy: 'skip-fasting' }))).toBeUndefined();
  });

  it('persists the answer', () => {
    expect(sanitizeDynamicHabit(habit({ suhoorPolicy: 'allow' })).suhoorPolicy).toBe('allow');
    expect(sanitizeDynamicHabit(habit({ suhoorPolicy: 'skip-fasting' })).suhoorPolicy).toBe('skip-fasting');
  });

  it('offers the three answers', () => {
    const html = renderToStaticMarkup(createElement(SuhoorAsk, { days: 3, onChoose: () => {}, onCancel: () => {} }));
    for (const text of ['يوجد سحور', 'اسمح', 'تخطَّ أيام الصيام', 'إلغاء']) expect(html).toContain(text);
  });
});

describe('365-day check', () => {
  let wake: ReturnType<typeof checkHabitYear>;
  beforeAll(() => {
    wake = checkHabitYear(habit({}), [], env);
  });

  it('counts Suhoor days so the prompt can ask once, and stops counting once answered', () => {
    expect(wake.suhoorDays).toBeGreaterThan(50);
    expect(checkHabitYear(habit({ suhoorPolicy: 'skip-fasting' }), [], env).suhoorDays).toBe(0);
    expect(checkHabitYear(habit({ suhoorPolicy: 'allow' }), [], env).suhoorDays).toBe(0);
  });

  it('blocks Save when the next due day hits a prayer, and suggests a gap that works', () => {
    const noon: DynamicHabit = habit({ magnet: undefined, fixedTime24: '11:55', anchor: 'duha' });
    const result = checkHabitYear(noon, [], env);
    expect(result.blockedReasonAr).toContain('صلاة');
    expect(result.suggestion?.fixedTime24).toBeDefined();
    expect(checkHabitYear({ ...noon, ...result.suggestion }, [], env).blockedReasonAr).toBeNull();
    expect(habitSaveBlockReason(undefined, noon, [], env)).toMatch(/^⛔.*أقرب وقت يعمل/);
    // A save that leaves the timing alone is never refused.
    expect(habitSaveBlockReason(noon, { ...noon, title: 'new' }, [], env)).toBeNull();
  });

  it('allows Save but counts the days when only later days collide', () => {
    const result = checkHabitYear(habit({ magnet: undefined, fixedTime24: '16:30', anchor: 'after-asr' }), [], env);
    expect(result.blockedReasonAr).toBeNull();
    expect(result.failDays).toBeGreaterThan(0);
  });

  it('guards assistant actions the same way', () => {
    const saved = habit({ magnet: undefined, fixedTime24: '11:00', anchor: 'duha' });
    const run = applyHabitActions([saved], [{ operation: 'update', title: 'h', durationMin: 90 }], env.todayIso,
      (before, after, list) => habitSaveBlockReason(before, after, list, env));
    expect(run.refused).toHaveLength(1);
    expect(run.next).toEqual([saved]);
    expect(run.results).toEqual([]);
  });
});

it('matches the daily grid on every date and names the walls that leave under five minutes', () => {
  const h = habit({ durationMin: 46, magnet: { period: 'sleep', edge: 'before', offsetMin: 8 } });
  const year = checkHabitYear(h, [], env);
  const counts: Record<string, number> = {};
  let first: string | undefined;
  let failures = 0;
  let shrunk = 0;
  for (let i = 0; i < 365; i++) {
    const iso = addDaysToIso(env.todayIso, i);
    const day = buildDayContext({ iso, location: env.homeLocation, profile: env.profile, timeZone: env.timeZone });
    const grid = buildDayTimelineModel({ ...day, todayIso: iso, profile: env.profile, habits: [h] });
    const failure = grid.unplacedBlocks.find((b) => b.habit?.id === h.id);
    if (failure) {
      first ??= iso;
      failures++;
      const prayer = day.prayers.find((p) => failure.conflictReasonAr.includes('صلاة ' + p.nameAr));
      expect(prayer).toBeDefined();
      const label = prayer!.nameAr;
      counts[label] = (counts[label] ?? 0) + 1;
    } else {
      const placed = grid.placedBlocks.find((b) => b.habitId === h.id)!;
      expect(placed.durationMin).toBeGreaterThanOrEqual(5);
      if (placed.durationMin < h.durationMin) shrunk++;
    }
  }
  expect(failures).toBeGreaterThan(0);
  expect(shrunk).toBeGreaterThan(0);
  expect(year).toMatchObject({ failDays: failures, blockerCounts: counts, firstFailDate: first, topBlockerLabel: 'العشاء' });
  const html = renderToStaticMarkup(createElement(HabitYearNote, { year, blocked: false, onApply: () => {} }));
  expect(html).toContain(`<bdi dir="ltr">${failures}</bdi> يوم تتعارض مع العشاء`);
  expect(html).toContain(`title="العشاء (${failures})"`);
});

describe('always-visible yearly simulation summary', () => {
  it('tracks elastic shrink days when a before-sleep habit fits all year with seasonal shrinkage', () => {
    const h = habit({ durationMin: 46, magnet: { period: 'sleep', edge: 'before' } });
    const year = checkHabitYear(h, [], env);
    expect(year.dueDays).toBe(365);
    expect(year.failDays).toBe(0);
    expect(year.shrunkDays).toBeGreaterThan(0);
    expect(year.minShrunkDuration).toBeGreaterThanOrEqual(5);
    expect(year.minShrunkDuration).toBeLessThan(46);
    const html = renderToStaticMarkup(createElement(HabitYearNote, { year, blocked: false, onApply: () => {} }));
    expect(html).toContain(`تعمل طوال السنة — تتقلص مرونياً في <bdi dir="ltr">${year.shrunkDays}</bdi> يوم (بحد أدنى <bdi dir="ltr">${year.minShrunkDuration}</bdi> د)`);
  });

  it('reports full-duration yearly fit when shrunkDays and failDays are zero', () => {
    const h = habit({ durationMin: 15, magnet: { period: 'asr', edge: 'after', offsetMin: 5 } });
    const year = checkHabitYear(h, [], env);
    expect(year.dueDays).toBe(365);
    expect(year.failDays).toBe(0);
    expect(year.shrunkDays).toBe(0);
    expect(year.minShrunkDuration).toBeUndefined();
    const html = renderToStaticMarkup(createElement(HabitYearNote, { year, blocked: false, onApply: () => {} }));
    expect(html).toContain(`تعمل بكامل مدتها طوال السنة (<bdi dir="ltr">${year.dueDays}/${year.dueDays}</bdi> يوم)`);
  });
});
