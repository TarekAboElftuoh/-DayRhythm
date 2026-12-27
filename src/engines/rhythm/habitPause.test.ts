import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/rhythm/habits';
import type { HabitPause } from '../../types/rhythm/waveOne';
import {
  activeHabitPause, applyHabitDayAction, habitConsistency, habitConsistencyRatio, habitDayState, shiftHabitDate,
} from './habitPause';

const today = '2026-06-15';
const habit: DynamicHabit = {
  id: 'habit', title: 'قراءة', status: 'active', anchor: 'after-fajr', durationMin: 15, completedDates: [],
};

describe('habit pause and consistency', () => {
  it.each<HabitPause['kind']>(['travel', 'illness', 'fasting', 'rest'])('includes both %s pause boundaries', (kind) => {
    const pause = { kind, startDate: '2026-06-13', endDate: today };
    expect(activeHabitPause(pause, '2026-06-12')).toBeUndefined();
    expect(habitDayState(habit, '2026-06-12', today, pause)).toBe('missed');
    expect(habitDayState(habit, '2026-06-13', today, pause)).toBe('skipped');
    expect(habitDayState(habit, today, today, pause)).toBe('skipped');
    expect(activeHabitPause(pause, '2026-06-16')).toBeUndefined();
  });

  it('counts 30 local date keys and excludes pending today, skips and paused dates', () => {
    expect(shiftHabitDate('2026-03-01', -1)).toBe('2026-02-28');
    const pause: HabitPause = { kind: 'rest', startDate: '2026-06-11', endDate: '2026-06-13' };
    const data: DynamicHabit = {
      ...habit,
      completedDates: ['2026-05-16', '2026-05-17', '2026-06-11'],
      dayOutcomes: { '2026-06-10': 'skipped', '2026-06-09': 'missed' },
    };
    const consistency = habitConsistency(data, today, pause);
    expect(consistency).toEqual({ windowEndDate: today, completedDays: 2, dueDays: 26 });
    expect(habitConsistencyRatio(consistency)).toBe(2 / 26);
  });

  it('honors cadence and the existing fasting preference', () => {
    const weekly: DynamicHabit = { ...habit, cadence: 'weekly', daysOfWeek: [1], skipOnFasting: true };
    expect(habitConsistency(weekly, today).dueDays).toBe(4);
    expect(habitDayState(weekly, today, today, undefined, true)).toBe('skipped');
    expect(habitDayState(weekly, '2026-06-14', today)).toBe('off');
    expect(habitConsistencyRatio(habitConsistency({ ...habit, status: 'planned' }, today))).toBeNull();
  });

  it('supports idempotent skip, undo and archival of elapsed pause days', () => {
    const skipped = applyHabitDayAction(habit, today, { kind: 'skip' });
    expect(habitDayState(skipped, today, today)).toBe('skipped');
    expect(applyHabitDayAction(skipped, today, { kind: 'skip' })).toBe(skipped);
    expect(habitDayState(applyHabitDayAction(skipped, today, { kind: 'unskip' }), today, today)).toBe('due');
    const pause: HabitPause = { kind: 'illness', startDate: '2026-06-13', endDate: '2026-06-16' };
    const archived = applyHabitDayAction(habit, today, { kind: 'archive-pause', pause });
    expect(archived.dayOutcomes).toEqual({ '2026-06-13': 'skipped', '2026-06-14': 'skipped' });
    expect(habitConsistency(archived, today)).toEqual(habitConsistency(habit, today, pause));
  });
});
