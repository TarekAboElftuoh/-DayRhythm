import { describe, it, expect } from 'vitest';
import { computeDailyRhythmPlan, DEFAULT_LIFE_PROFILE, resolveHabitsForDay } from '../lifeRhythmEngine';
import type { DynamicHabit } from '../../types/dayrhythm';

const habit: DynamicHabit = {
  id: 'h', title: 'قراءة', status: 'active', anchor: 'after-dhuhr', durationMin: 15, completedDates: [],
};
const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, [], { todayWeekday: 0, tomorrowWeekday: 1, fastingOverride: 'normal' });
const resolve = (h: DynamicHabit) =>
  resolveHabitsForDay({
    habits: [h], prayers: [], plan, todayIso: '2026-11-29', weekday: 0,
    freeWindows: [{ startMin: 600, endMin: 900, durationMin: 300, label: '' }],
  })[0];

describe('resolveHabitsForDay activeAnchor', () => {
  it('follows a habit moved before Dhuhr (today override or fixed time)', () => {
    const moved = resolve({ ...habit, dailyOverrides: { '2026-11-29': { startMin: 660, durationMin: 10 } } });
    expect(moved.slot).toMatchObject({ startMin: 660, endMin: 670 });
    expect(moved.activeAnchor).toBe('duha');

    const fixed = resolve({ ...habit, fixedTime24: '11:00' });
    expect(fixed.slot?.startMin).toBe(660);
    expect(fixed.activeAnchor).toBe('duha');
  });

  it('follows monthly and biweekly cadence, not only weekdays', () => {
    const due = (patch: Partial<DynamicHabit>) => resolve({ ...habit, ...patch }).dueToday;
    expect(due({ cadence: 'monthly', dayOfMonth: 29 })).toBe(true);
    expect(due({ cadence: 'monthly', dayOfMonth: 28 })).toBe(false);
    expect(due({ cadence: 'biweekly', biweeklyStartIso: '2026-11-15' })).toBe(true);
    expect(due({ cadence: 'biweekly', biweeklyStartIso: '2026-11-22' })).toBe(false);
  });

  it('keeps the stored anchor when not moved', () => {
    expect(resolve(habit).activeAnchor).toBeUndefined();
  });

  it('keeps a before-sleep anchor when the fixed time is inside its own window', () => {
    const start = plan.bedtimeMin - 30;
    const [res] = resolveHabitsForDay({
      habits: [{ ...habit, anchor: 'before-sleep', fixedTime24: `${Math.floor(start / 60)}:${String(start % 60).padStart(2, '0')}` }],
      prayers: [], plan, todayIso: '2026-11-29', weekday: 0,
      freeWindows: [{ startMin: start - 30, endMin: start + 30, durationMin: 60, label: '' }],
    });
    expect(res.slot?.startMin).toBe(start);
    expect(res.activeAnchor).toBeUndefined();
  });
});
