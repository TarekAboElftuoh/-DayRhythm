import { describe, it, expect } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { applyHabitActions } from '../../app/applyHabitActions';
import { wallsFor } from './gridWalls';
import { canOverlap, dropFromOverlapPairs, setOverlapPair } from './habitOverlap';
import { resolvePinnedSlots } from './habitPriority';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';
import type { DayTimelinePlacedItem } from './timelineTypes';

const fixed = (id: string, fixedTime24: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'duha', durationMin: 30, completedDates: [], fixedTime24, ...extra,
});
const slotsOf = (habits: DynamicHabit[]) =>
  resolvePinnedSlots({ habits, todayIso: ISO, weekday: 2, prayers, plan, profile });

const a = fixed('a', '09:00');
const b = fixed('b', '09:10');
const c = fixed('c', '09:20');
/** Every pair allowed. */
const allowAll = (habits: DynamicHabit[]) =>
  habits.reduce((list, x) => habits.reduce((l, y) => setOverlapPair(l, x.id, y.id, true), list), habits);

describe('habit-on-habit overlap', () => {
  it('is blocked by default and names the habit to allow', () => {
    expect(slotsOf([a, b]).get('b')?.blocked).toMatchObject({ reasonAr: 'يتداخل مع «a»', habitId: 'a' });
  });

  it('is allowed for a pair, stored on both sides until removed from either', () => {
    const paired = setOverlapPair([a, b], 'b', 'a', true);
    expect(paired.map((h) => h.allowOverlapWith)).toEqual([['b'], ['a']]);
    expect([...slotsOf(paired).values()].every((s) => !s.blocked)).toBe(true);
    expect(setOverlapPair(paired, 'a', 'b', false).map((h) => h.allowOverlapWith)).toEqual([undefined, undefined]);
    // A one-sided leftover is no permission.
    expect(canOverlap(paired[0], b)).toBe(false);
  });

  it('never lets a third habit into a minute two already share, even with permission', () => {
    const third = slotsOf(allowAll([a, b, c])).get('c')?.blocked;
    expect(third?.reasonAr).toContain('الحد عادتان');
    expect(third?.habitId).toBeUndefined();
  });

  it('does not offer permission that could not help', () => {
    const [x, y] = allowAll([a, b]);
    expect(slotsOf([x, y, c]).get('c')?.blocked?.habitId).toBeUndefined();
  });

  it('allows a third where only one habit is', () => {
    const late = fixed('c', '09:35');
    expect(slotsOf(allowAll([a, b, late])).get('c')?.blocked).toBeNull();
  });

  it('never opens prayer or sleep', () => {
    for (const time of ['12:00', '23:30']) {
      const pair = allowAll([fixed('a', time), fixed('b', time)]);
      const kinds = [...slotsOf(pair).values()].map((s) => s.blocked?.kind);
      expect(kinds).toEqual(time === '12:00' ? ['prayer', 'prayer'] : ['sleep', 'sleep']);
    }
  });

  it('cleans the id out of paired habits on delete', () => {
    const paired = allowAll([a, b]);
    expect(dropFromOverlapPairs(paired.filter((h) => h.id !== 'a'), 'a')[0].allowOverlapWith).toBeUndefined();
    const { next } = applyHabitActions(paired, [{ operation: 'remove', habitId: 'a', title: 'a' }], ISO);
    expect(next.map((h) => [h.id, h.allowOverlapWith])).toEqual([['b', undefined]]);
  });

  it('makes a partner passable on the grid, but not the shared minutes of two others', () => {
    const item = (habit: DynamicHabit, startMin: number): DayTimelinePlacedItem => ({
      id: habit.id, kind: 'habit', sourceId: habit.id, title: habit.id, emoji: '📌', startMin, durationMin: 30,
      endMin: startMin + 30, completed: false, energyCategory: 'light', habit,
    });
    const [x, y, z] = allowAll([a, b, c]);
    expect(wallsFor(item(x, 540), { placedBlocks: [item(x, 540), item(y, 600)] }, [])).toEqual([]);
    expect(wallsFor(item(x, 540), { placedBlocks: [item(x, 540), item(y, 600), item(z, 620)] }, []))
      .toEqual([{ start: 620, end: 630 }]);
  });
});
