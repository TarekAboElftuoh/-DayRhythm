import { describe, expect, it } from 'vitest';
import { inboxInsertPatch, isTrimmedToFit, resolveGapSlot } from './useFreeGapPicker';
import { applyHabitAt } from './useHabitFormState';

const gap = { startMin: 9 * 60, endMin: 10 * 60 };

describe('resolveGapSlot', () => {
  it('snaps a started gap up to the next 5 minutes and shrinks it', () => {
    expect(resolveGapSlot(gap, 9 * 60 + 12)).toEqual({ startMin: 9 * 60 + 15, lengthMin: 45 });
    expect(resolveGapSlot(gap, 9 * 60 + 15)).toEqual({ startMin: 9 * 60 + 15, lengthMin: 45 });
  });

  it('leaves an upcoming gap, or a gap on a future day, as it is', () => {
    expect(resolveGapSlot(gap, 8 * 60)).toEqual({ startMin: 9 * 60, lengthMin: 60 });
    expect(resolveGapSlot(gap, null)).toEqual({ startMin: 9 * 60, lengthMin: 60 });
  });

  it('offers nothing when under 5 minutes are left', () => {
    expect(resolveGapSlot(gap, 9 * 60 + 56)).toBeNull();
    expect(resolveGapSlot(gap, 11 * 60)).toBeNull();
  });
});

describe('inboxInsertPatch', () => {
  const slot = { startMin: 13 * 60 + 5, lengthMin: 20 };

  it('trims a task longer than the slot', () => {
    expect(isTrimmedToFit({ durationMin: 45 }, 20)).toBe(true);
    expect(inboxInsertPatch({ durationMin: 45 }, '2026-12-10', slot)).toEqual({
      scheduledDate: '2026-12-10', scheduledTime: '13:05', rolledOver: undefined, durationMin: 20,
    });
  });

  it('keeps a fitting duration untouched', () => {
    expect(inboxInsertPatch({ durationMin: 20 }, '2026-12-10', slot)).not.toHaveProperty('durationMin');
  });

  it('keeps a point task a point', () => {
    const patch = inboxInsertPatch({}, '2026-12-10', slot);
    expect(patch).not.toHaveProperty('durationMin');
    expect(patch.scheduledTime).toBe('13:05');
  });
});

describe('applyHabitAt', () => {
  const run = (startMin: number, durationMin: number) => {
    const calls: Array<[string, (string | number)?]> = [];
    applyHabitAt(
      {
        open: () => calls.push(['open']),
        setTime: (v) => calls.push(['time', v]),
        setAnchor: (v) => calls.push(['anchor', v]),
        setDuration: (v) => calls.push(['duration', v]),
      },
      { startMin, durationMin, anchor: 'after-asr' }
    );
    return calls;
  };

  it('opens the form first, then sets the fixed time, its anchor and the duration', () => {
    expect(run(17 * 60 + 30, 30)).toEqual([['open'], ['time', '17:30'], ['anchor', 'after-asr'], ['duration', 30]]);
  });

  it('clamps the duration to the habit limit', () => {
    expect(run(0, 600)[3]).toEqual(['duration', 240]);
  });
});
