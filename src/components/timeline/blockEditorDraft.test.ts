import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { exactSlot } from '../../engines/rhythm/resizeClamp';
import { dayTaskMovePatch } from '../../engines/rhythm/dayTaskTimeline';
import { conflictSpanMin, initialDraft, isPointItem } from './useBlockEditorDraft';

const dayTask = (durationMin: number) => ({ id: 'placed_daytask_d1', kind: 'task' as const, startMin: 600, durationMin, dayTaskId: 'd1' });

describe('block editor draft', () => {
  it('a point DayTask opens with duration 0', () => {
    expect(isPointItem(dayTask(0))).toBe(true);
    expect(initialDraft(dayTask(0))).toEqual({ startMin: 600, durationMin: 0 });
  });

  it('a timed DayTask keeps its length', () => {
    expect(isPointItem(dayTask(45))).toBe(false);
    expect(initialDraft(dayTask(45)).durationMin).toBe(45);
  });

  it('a reminder habit is a point; a normal habit is not', () => {
    const h = (reminderOnly: boolean) => ({ startMin: 600, durationMin: 15, habit: { reminderOnly } as DynamicHabit });
    expect(isPointItem(h(true))).toBe(true);
    expect(isPointItem(h(false))).toBe(false);
    expect(initialDraft(h(false)).durationMin).toBe(15);
  });

  it('wraps the start into the day', () => {
    expect(initialDraft({ ...dayTask(0), startMin: 1445 }).startMin).toBe(5);
  });

  it('checks conflicts over 5 minutes for a point task', () => {
    expect(conflictSpanMin(true, 0)).toBe(5);
    expect(conflictSpanMin(false, 30)).toBe(30);
  });

  it('saving a point DayTask leaves its stored duration unset', () => {
    const draft = initialDraft(dayTask(0));
    const slot = exactSlot(dayTask(0), { startMin: 660, durationMin: draft.durationMin });
    expect(slot.durationMin).toBe(0);
    expect(dayTaskMovePatch('2026-12-01', undefined, slot.durationMin, '11:00')).not.toHaveProperty('durationMin');
  });
});
