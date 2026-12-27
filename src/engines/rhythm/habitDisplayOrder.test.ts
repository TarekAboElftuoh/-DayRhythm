import { describe, it, expect } from 'vitest';
import type { ResolvedHabitPlacement } from '../../types/dayrhythm';
import { countDueHabits, orderHabitsForDisplay } from './habitDisplayOrder';

const WAKE = 5 * 60;

const item = (id: string, startMin: number | null, patch: Partial<ResolvedHabitPlacement> = {}): ResolvedHabitPlacement => ({
  habit: { id } as ResolvedHabitPlacement['habit'],
  dueToday: true,
  completedToday: false,
  slot: startMin === null ? null : { startMin, endMin: startMin + 15, time24: '', windowLabel: '' },
  isFallbackSlot: false,
  isFlexibleUnplaced: startMin === null,
  ...patch,
});
const ids = (items: ResolvedHabitPlacement[]) => orderHabitsForDisplay(items, WAKE).map((r) => r.habit.id);

describe('orderHabitsForDisplay', () => {
  it('sorts due habits by time', () => {
    expect(ids([item('night', 21 * 60), item('morning', 6 * 60), item('noon', 13 * 60)])).toEqual(['morning', 'noon', 'night']);
  });

  it('puts an after-midnight habit last', () => {
    expect(ids([item('late', 30), item('evening', 20 * 60), item('morning', 6 * 60)])).toEqual(['morning', 'evening', 'late']);
  });

  it('orders timed, flexible, not due, then done', () => {
    const list = [
      item('done', 6 * 60, { completedToday: true }),
      item('off', null, { dueToday: false, isFlexibleUnplaced: false }),
      item('flex', null),
      item('timed', 22 * 60),
    ];
    expect(ids(list)).toEqual(['timed', 'flex', 'off', 'done']);
  });

  it('returns a habit to its place after undo', () => {
    const list = [item('a', 8 * 60), item('b', 9 * 60), item('c', 9 * 60)];
    const done = list.map((r) => (r.habit.id === 'b' ? { ...r, completedToday: true } : r));
    expect(ids(done)).toEqual(['a', 'c', 'b']);
    expect(ids(list)).toEqual(['a', 'b', 'c']);
  });

  it('does not mutate the input', () => {
    const list = [item('b', 9 * 60), item('a', 8 * 60)];
    orderHabitsForDisplay(list, WAKE);
    expect(list.map((r) => r.habit.id)).toEqual(['b', 'a']);
  });

  it('keeps a completed habit in its active position while held, then sinks on release', () => {
    const list = [item('a', 8 * 60), item('b', 9 * 60, { completedToday: true }), item('c', 10 * 60)];
    expect(orderHabitsForDisplay(list, WAKE, new Set(['b'])).map((r) => r.habit.id)).toEqual(['a', 'b', 'c']);
    expect(orderHabitsForDisplay(list, WAKE).map((r) => r.habit.id)).toEqual(['a', 'c', 'b']);
  });
});

describe('countDueHabits', () => {
  it('counts only habits due today', () => {
    const list = [
      item('a', 8 * 60, { completedToday: true }),
      item('b', null),
      item('off', null, { dueToday: false }),
      item('offDone', null, { dueToday: false, completedToday: true }),
    ];
    expect(countDueHabits(list)).toEqual({ done: 1, total: 2 });
  });
});

it('puts upcoming habits before ones already missed today', () => {
  const at = (id: string, startMin: number) =>
    ({ habit: { id }, dueToday: true, completedToday: false, slot: { startMin, endMin: startMin + 10 } }) as never;
  const ids = orderHabitsForDisplay([at('morning', 360), at('evening', 1200), at('noon', 720)], 300, undefined, 700)
    .map((r) => r.habit.id);
  expect(ids).toEqual(['noon', 'evening', 'morning']);
});
