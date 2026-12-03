import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../types/dayrhythm';
import { applyHabitActions } from './applyHabitActions';

const habit: DynamicHabit = { id: 'hab_1', title: 'قراءة', status: 'active', anchor: 'duha', durationMin: 20, completedDates: [] };

describe('applyHabitActions', () => {
  it('applies actions in order, reports each, and leaves the input alone', () => {
    const prev = [habit];
    const { next, results } = applyHabitActions(
      prev,
      [
        { operation: 'update', title: 'قراءة', durationMin: 45 },
        { operation: 'toggle_today', title: 'قراءة' },
        { operation: 'add', title: 'مشي' },
        { operation: 'remove', title: 'غير موجود' },
      ],
      '2026-12-03'
    );
    expect(prev).toEqual([habit]);
    expect(next.map((h) => [h.title, h.durationMin])).toEqual([['قراءة', 45], ['مشي', 30]]);
    expect(next[0].completedDates).toEqual(['2026-12-03']);
    expect(results.map((r) => r.status)).toEqual(['active', 'completed', 'active']);
  });

  it.each(['update', 'pause'] as const)('%s clears the magnet only when the anchor changes', (operation) => {
    const linked: DynamicHabit = { ...habit, magnet: { period: 'dhuhr', edge: 'after' } };
    const run = (anchor?: DynamicHabit['anchor']) =>
      applyHabitActions([linked], [{ operation, title: 'قراءة', anchor }], '2026-12-03').next[0].magnet;
    expect(run()).toEqual(linked.magnet);
    expect(run('duha')).toEqual(linked.magnet);
    expect(run('after-asr')).toBeUndefined();
  });
});
