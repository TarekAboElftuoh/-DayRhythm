import { describe, expect, it } from 'vitest';
import { newlyUnplacedHabitIds, unplacedHabitIds, prayerShiftMessageAr } from './prayerShiftAlert';

const r = (id: string, dueToday: boolean, slot: unknown, completedToday = false) =>
  ({ habit: { id }, dueToday, slot, completedToday }) as never;

describe('prayer shift detector', () => {
  it('lists only due, unplaced, not-done habits', () => {
    expect(unplacedHabitIds([r('a', true, null), r('b', true, {}), r('c', false, null), r('d', true, null, true)])).toEqual(['a']);
  });
  it('reports only habits that newly dropped out', () => {
    expect(newlyUnplacedHabitIds(new Set(['a']), ['a', 'b', 'c'])).toEqual(['b', 'c']);
    expect(newlyUnplacedHabitIds(new Set(['a']), ['a'])).toEqual([]);
  });
  it('names the count in Arabic', () => {
    expect(prayerShiftMessageAr(2)).toContain('2');
  });
});
