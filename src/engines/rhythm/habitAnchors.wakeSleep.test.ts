import { describe, expect, it } from 'vitest';
import { anchorWindowStart, getHabitAnchorWindow } from './habitAnchors';
import { resolveHabitAlarmMin } from './habitSchedule';
import type { DailyRhythmPlan, DynamicHabit } from '../../types/dayrhythm';

const plan = (wakeMin: number, bedtimeMin: number) =>
  ({ wakeMin, bedtimeMin, sunriseMin: 360, maghribMin: 1080 }) as unknown as DailyRhythmPlan;

const habit = (anchor: DynamicHabit['anchor']): DynamicHabit => ({
  id: 'h', title: 't', status: 'active', anchor, durationMin: 20, completedDates: [],
});

describe('wake/sleep habit anchors', () => {
  it('after-wake starts at wake time and shifts with it', () => {
    expect(resolveHabitAlarmMin(habit('after-wake'), '2026-01-01', [], plan(400, 1380))).toBe(400);
    expect(resolveHabitAlarmMin(habit('after-wake'), '2026-01-01', [], plan(430, 1380))).toBe(430);
  });

  it('before-sleep ends right before bedtime', () => {
    const w = getHabitAnchorWindow('before-sleep', [], plan(400, 1380));
    expect(w?.end).toBe(1375);
    expect(anchorWindowStart(w!, 20)).toBe(1355);
    expect(resolveHabitAlarmMin(habit('before-sleep'), '2026-01-01', [], plan(400, 1380))).toBe(1355);
  });
});
