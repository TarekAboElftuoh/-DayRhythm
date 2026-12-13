import { describe, expect, it } from 'vitest';
import { heroConfirmSnapshot, pendingHeroHabit } from './heroConfirmSnapshot';

const today = '2026-12-13';
const block = { id: 'a', emojiPair: '', startMin: 540, durationMin: 30, isAnchor: false };
const opened = heroConfirmSnapshot(null, block.id, block, 'Original', today);

describe('hero confirmation', () => {
  it('keeps the original task and display after edits, rotation or removal', () => {
    expect(opened).toMatchObject({ id: 'a', title: 'Original', startMin: 540, durationMin: 30 });
    for (const current of [{ ...block, startMin: 600 }, { ...block, id: 'b' }, null]) {
      expect(heroConfirmSnapshot(opened, 'a', current, 'Changed', today)).toBe(opened);
    }
  });

  it('releases the snapshot on close and requires a new request', () => {
    const closed = heroConfirmSnapshot(opened, null, null, '', today);
    expect(closed).toBeNull();
    expect(heroConfirmSnapshot(closed, null, block, 'Returned', today)).toBeNull();
    expect(heroConfirmSnapshot(closed, 'a', block, 'Reopened', today)?.title).toBe('Reopened');
  });

  it('captures a different task on a new request', () => {
    const next = heroConfirmSnapshot(opened, 'b', { ...block, id: 'b' }, 'Second', today);
    expect(next).toMatchObject({ id: 'b', title: 'Second' });
  });

  it('rejects stale requests, anchors and confirmations from yesterday', () => {
    expect(heroConfirmSnapshot(null, 'a', null, '', today)).toBeNull();
    expect(heroConfirmSnapshot(opened, 'b', block, '', today)).toBeNull();
    expect(heroConfirmSnapshot(null, 'a', { ...block, isAnchor: true }, '', today)).toBeNull();
    expect(heroConfirmSnapshot(opened, 'a', block, '', '2026-12-14')).toBeNull();
  });
});

describe('hero habit completion', () => {
  const habit = { id: 'read_more', completedDates: ['2026-12-12'] };
  const placement = { habit, completedToday: false };
  const done = { ...habit, completedDates: [today] };

  it('allows an unfinished habit and preserves its full id', () => {
    expect(pendingHeroHabit('habit_read_more', today, [habit], [placement])).toBe(habit.id);
  });

  it('skips a habit completed elsewhere even when one source is stale', () => {
    expect(pendingHeroHabit('habit_read_more', today, [done], [placement])).toBeNull();
    expect(pendingHeroHabit('habit_read_more', today, [habit], [{ ...placement, completedToday: true }])).toBeNull();
    expect(pendingHeroHabit('habit_read_more', today, [habit], [{ ...placement, habit: done }])).toBeNull();
  });

  it('checks resolved habits when the habit list is unavailable', () => {
    expect(pendingHeroHabit('habit_read_more', today, undefined, [placement])).toBe(habit.id);
    expect(pendingHeroHabit('habit_read_more', today, undefined, [{ ...placement, habit: done }])).toBeNull();
  });

  it('skips removed habits', () => {
    expect(pendingHeroHabit('habit_read_more', today, [], [placement])).toBeNull();
    expect(pendingHeroHabit('habit_read_more', today, undefined, undefined)).toBeNull();
  });
});
