/** Owner decision: items allowed to overlap stay together in «إزاحة» and in "defer what follows". */
import { describe, expect, it } from 'vitest';
import { planCascadeReplan } from '../../rhythm/cascadeReplan';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../rhythm/timelineTypes';
import { rippleShiftFollowingBlocks } from '../../../components/timeline/timelineRipple';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';

const item = (id: string, startMin: number, durationMin: number, patch: Partial<DayTimelinePlacedItem> = {}): DayTimelinePlacedItem =>
  ({ id, kind: 'task', sourceId: id, title: id, emoji: '📌', startMin, endMin: startMin + durationMin, durationMin, completed: false, energyCategory: 'light', ...patch });
const shared = { allowOverlap: true };
const wall = (startMin: number, endMin: number): DayTimelineLockedBlock =>
  ({ id: 'w', kind: 'prayer', titleAr: 'w', emoji: '', startMin, endMin, durationMin: endMin - startMin, isLocked: true });

const shift = (placedBlocks: DayTimelinePlacedItem[], shiftMin: number, lockedBlocks: DayTimelineLockedBlock[] = [], nowMin = 590) => {
  const plan = planCascadeReplan({ placedBlocks, lockedBlocks, nowMin, shiftMin });
  return { starts: Object.fromEntries(plan.moves.map((m) => [m.item.id, m.nextStartMin])), out: plan.overflow.map((o) => o.item.id), plan };
};
const defer = (placedBlocks: DayTimelinePlacedItem[], shiftMin: number, lockedBlocks: DayTimelineLockedBlock[] = []) =>
  Object.fromEntries(rippleShiftFollowingBlocks({ anchorItem: item('open', 590, 5), placedBlocks, lockedBlocks, shiftMin })
    .map((c) => [c.item.id, c.nextStartMin]));

describe('items allowed to overlap', () => {
  const pair = [item('a', 600, 60), item('b', 615, 30, shared)];

  it('move by the same amount in both, and the next one follows the longer', () => {
    const day = [...pair, item('c', 660, 20)];
    expect(shift(day, 15).starts).toEqual({ a: 615, b: 630, c: 675 });
    expect(defer(day, 15)).toEqual({ a: 615, b: 630, c: 675 });
  });

  it('jump a prayer as one, even when only one of them meets it', () => {
    const walls = [wall(665, 695)];
    expect(shift(pair, 15, walls).starts).toEqual({ a: 695, b: 710 });
    expect(defer(pair, 15, walls)).toEqual({ a: 695, b: 710 });
  });

  it('leave the day as one when there is no room', () => {
    const late = [item('a', 1350, 60), item('b', 1365, 30, shared)];
    expect(shift(late, 60).out).toEqual(['a', 'b']);
    expect(defer(late, 60)).toEqual({});
  });

  it('habits that may share time stay together; an exclusive one is pushed apart', () => {
    const habit = (id: string, startMin: number, lockMerge = false) => item(id, startMin, 30, {
      kind: 'habit', habit: sanitizeDynamicHabit({ id, title: id, status: 'active', anchor: 'duha', durationMin: 30, completedDates: [], lockMerge }),
    });
    expect(shift([habit('x', 600), habit('y', 610)], 15).starts).toEqual({ x: 615, y: 625 });
    expect(shift([habit('x', 600, true), habit('y', 610)], 15).starts).toEqual({ x: 615, y: 645 });
  });

  it('a task laid over a Google meeting stays with it', () => {
    const day = [item('meet', 600, 60, { kind: 'event', googleEventId: 'g' }), item('b', 615, 30, shared), item('c', 660, 20)];
    expect(shift(day, 30).starts).toEqual({ c: 690 });
    expect(defer(day, 30)).toEqual({ c: 690 });
  });

  it('a card already running does not stand in the way of one allowed over it', () => {
    const { starts } = shift([item('now', 580, 120), item('b', 615, 30, shared)], 15);
    expect(starts).toEqual({ b: 630 });
  });

  it('two items that merely collide are still separated, and every item is counted once', () => {
    const { starts, plan } = shift([item('a', 600, 60), item('b', 615, 30)], 15);
    expect(starts).toEqual({ a: 615, b: 675 });
    expect(plan.moves.length + plan.overflow.length + plan.anchoredCount).toBe(2);
  });
});
