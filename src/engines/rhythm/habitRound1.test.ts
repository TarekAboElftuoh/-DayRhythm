/** Round 1: 1-minute habit precision and the new constraint fields. */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit, FreeWindow } from '../../types/dayrhythm';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { exactSlot } from './resizeClamp';
import { resolveMagnetSlots } from './habitMagnet';
import { ISO, linked, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import { pickScientificFreeSlot } from './timelineHelpers';
import { buildDayTimelineModel } from './timelineBuilder';

const habit = (over: Partial<DynamicHabit> = {}): DynamicHabit =>
  ({ id: 'h', title: 'عادة', status: 'active', anchor: 'any-free-slot', durationMin: 15, completedDates: [], ...over });
/** save → JSON (storage / sync) → load */
const roundTrip = (h: Partial<DynamicHabit>) => sanitizeDynamicHabit(JSON.parse(JSON.stringify(sanitizeDynamicHabit(h))));

describe('1-minute precision', () => {
  it('keeps duration and gap to the minute, within bounds', () => {
    expect(roundTrip(habit({ durationMin: 3 })).durationMin).toBe(3);
    expect(roundTrip(habit({ durationMin: 1 })).durationMin).toBe(1);
    expect(roundTrip(habit({ durationMin: 0 })).durationMin).toBe(1);
    expect(roundTrip(habit({ durationMin: 999 })).durationMin).toBe(240);
    for (const offsetMin of [12, 2]) {
      expect(roundTrip(habit({ magnet: { period: 'asr', edge: 'after', offsetMin } })).magnet?.offsetMin).toBe(offsetMin);
    }
    const dailyOverrides = { [ISO]: { startMin: 600, durationMin: 4 } };
    expect(roundTrip(habit({ dailyOverrides })).dailyOverrides?.[ISO].durationMin).toBe(4);
  });

  it('keeps the constraint fields and drops invalid values', () => {
    const extra = { reminderOnly: true, allowOverlapWith: ['hab_a', 'hab_b'], suhoorPolicy: 'allow' as const };
    expect(roundTrip(habit(extra))).toMatchObject(extra);
    const bad = roundTrip({ ...habit(), reminderOnly: 'yes', allowOverlapWith: [' ', 5], suhoorPolicy: 'never' } as never);
    for (const key of ['reminderOnly', 'allowOverlapWith', 'suhoorPolicy']) expect(bad).not.toHaveProperty(key);
  });

  it('saves exact minutes on a timeline move and on a resize', () => {
    const item = { id: 'placed_habit_h', kind: 'habit' as const, startMin: 600, durationMin: 3 };
    expect(exactSlot(item, { startMin: 603, durationMin: 3 })).toEqual({ startMin: 603, durationMin: 3, mode: 'move' });
    expect(exactSlot(item, { startMin: 600, durationMin: 12 })).toEqual({ startMin: 600, durationMin: 12, mode: 'resize' });
  });
});

describe('short habits keep their real length in free slots', () => {
  it('fits a 3-min habit into a 4-min gap and keeps the small leftovers', () => {
    const windows: FreeWindow[] = [{ startMin: 600, endMin: 604, durationMin: 4, label: '' }];
    const slot = pickScientificFreeSlot({ title: 'عادة', durationMin: 3, remainingWindows: windows, prayers, plan, claim: true });
    expect(slot).toMatchObject({ startMin: 600, endMin: 603 });
    expect(windows).toMatchObject([{ startMin: 603, endMin: 604, durationMin: 1 }]);
  });

  it('places the same 3 minutes on the timeline and the Today list', () => {
    const habits = [habit({ durationMin: 3 })];
    const day = { habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions };
    const placed = buildDayTimelineModel(day).placedBlocks.find((p) => p.habitId === 'h')!;
    const today = resolveHabitsForDay(day)[0].slot!;
    expect(placed.endMin - placed.startMin).toBe(3);
    expect(today.endMin - today.startMin).toBe(3);
  });

  it('gives a linked habit its real length', () => {
    const slot = resolveMagnetSlots({ habits: [linked('h', 'dhuhr', 'after', { durationMin: 2 })], todayIso: ISO, weekday: 2, prayers, plan, profile }).get('h')!;
    expect(slot.endMin - slot.startMin).toBe(2);
  });
});
