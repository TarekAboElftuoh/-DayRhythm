/** Flexible habits added today never start in the past; habits stay unlocked in the grid. */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { isBackgroundTimelineItem } from '../../components/timeline/types';
import { resolveHabitFallbackStartMin } from '../../app/habitUpcoming';
import { ISO, linked, plan, prayers, profile, sunSessions } from './magnetFixtures';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';
import type { DayTimelinePlacedItem } from './timelineTypes';

const NOW = 14 * 60 + 7;
const idAt = (iso: string, tag: string) => `hab_${Date.parse(`${iso}T09:00:00Z`).toString(36)}_${tag}`;
const habit = (id: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: 'قراءة', status: 'active', anchor: 'any-free-slot', durationMin: 15, completedDates: [], ...extra,
});

function both(habits: DynamicHabit[], nowMin: number | undefined = NOW) {
  const input = { habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions, nowMin };
  const list = resolveHabitsForDay(input);
  const grid = buildDayTimelineModel(input).placedBlocks;
  return habits.map((h) => {
    const row = list.find((r) => r.habit.id === h.id)!;
    return {
      list: row.slot?.startMin ?? null,
      grid: grid.find((p) => p.habitId === h.id)?.startMin ?? null,
      row,
      resolved: list,
    };
  });
}

describe('flexible habit added today', () => {
  const fresh = habit(idAt(ISO, 'a'));
  const old = habit(idAt('2026-11-20', 'b'));

  it.each(['قراءة', 'تمرين رياضة', 'مراجعة الكود'])('«%s» starts after now, same in list and grid', (title) => {
    const [r] = both([{ ...fresh, title }]);
    expect(r.list).not.toBeNull();
    expect(r.list!).toBeGreaterThanOrEqual(NOW);
    expect(r.grid).toBe(r.list);
  });

  it('two new ones both land after now and match', () => {
    for (const r of both([fresh, habit(idAt(ISO, 'c'))])) {
      expect(r.list!).toBeGreaterThanOrEqual(NOW);
      expect(r.grid).toBe(r.list);
    }
  });

  it('an older flexible habit keeps its earlier slot', () => {
    const [r] = both([old]);
    expect(r.list!).toBeLessThan(NOW);
    expect(r.grid).toBe(r.list);
    expect(r.list).toBe(both([old], undefined)[0].list);
  });

  it.each([
    ['fixed', habit(idAt(ISO, 'f'), { fixedTime24: '10:30' })],
    ['magnet', { ...linked('m', 'dhuhr', 'after'), id: idAt(ISO, 'm') }],
    ['completed', habit(idAt(ISO, 'd'), { completedDates: [ISO] })],
  ])('%s habits stay put', (_name, h) => {
    const [now] = both([h]);
    const [without] = both([h], undefined);
    expect([now.list, now.grid]).toEqual([without.list, without.grid]);
  });

  it('does not ring from a start that follows the clock', () => {
    const [r] = both([fresh]);
    expect(r.row.isDrifting).toBe(true);
    expect(resolveHabitFallbackStartMin(r.resolved, fresh.id)).toBeNull();
    const [later] = both([fresh], NOW + 6);
    expect(later.list!).toBeGreaterThan(r.list!);
  });

  it('non-timestamp ids are not treated as new', () => {
    const [r] = both([habit('hab_water')]);
    expect(r.list!).toBeLessThan(NOW);
  });
});

describe('grid locking', () => {
  const item = (title: string, extra: Partial<DayTimelinePlacedItem>) =>
    ({ id: 'x', sourceId: 'x', kind: 'habit', title, emoji: '✨', startMin: 0, endMin: 5, durationMin: 5, ...extra }) as DayTimelinePlacedItem;

  it.each(['شرب ماء', 'أذكار الشروق', 'فيتامين د'])('a habit titled «%s» stays unlocked', (title) => {
    expect(isBackgroundTimelineItem(item(title, {}))).toBe(false);
    expect(isBackgroundTimelineItem(item(title, { emoji: '💧' }))).toBe(false);
  });

  it.each([
    ['كوب ماء', '💧'],
    ['جرعة الدواء', '💊'],
    ['جلسة شمس', '☀️'],
  ])('real «%s» stays locked', (title, emoji) => {
    expect(isBackgroundTimelineItem(item(title, { kind: 'event', emoji }))).toBe(true);
  });
});
