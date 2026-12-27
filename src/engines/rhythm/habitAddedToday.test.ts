/** Flexible habits added today are pinned from the time they were added; habits stay unlocked in the grid. */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { isBackgroundTimelineItem } from '../../components/timeline/types';
import { resolveHabitFallbackStartMin } from '../../app/habitUpcoming';
import { ISO, linked, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';
import type { DayTimelinePlacedItem } from './timelineTypes';

// 12:07 UTC is 14:07 in Cairo; the pin is the next 5-minute mark.
const PIN = 14 * 60 + 10;
const idAt = (iso: string, tag: string, utc = '12:07') => `hab_${Date.parse(`${iso}T${utc}:00Z`).toString(36)}_${tag}`;
const habit = (id: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: 'قراءة', status: 'active', anchor: 'any-free-slot', durationMin: 15, completedDates: [], ...extra,
});

function both(habits: DynamicHabit[], nowMin?: number) {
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

  it.each(['قراءة', 'تمرين رياضة', 'مراجعة الكود'])('«%s» starts after it was added, same in list and grid', (title) => {
    const [r] = both([{ ...fresh, title }]);
    expect(r.list).not.toBeNull();
    expect(r.list!).toBeGreaterThanOrEqual(PIN);
    expect(r.grid).toBe(r.list);
  });

  it('stays put as the clock advances and rings normally', () => {
    const [first] = both([fresh], PIN - 3);
    for (const now of [PIN, PIN + 6, PIN + 180]) {
      const [r] = both([fresh], now);
      expect([r.list, r.grid]).toEqual([first.list, first.list]);
      expect(resolveHabitFallbackStartMin(r.resolved, fresh.id)).toBe(first.list);
    }
  });

  it('each new habit keeps its own pin, whatever the list order', () => {
    const later = habit(idAt(ISO, 'c', '15:00'));
    const [late, early] = both([later, fresh]);
    expect(early.list).toBe(both([fresh])[0].list);
    expect(late.list!).toBeGreaterThanOrEqual(17 * 60);
    expect([late.grid, early.grid]).toEqual([late.list, early.list]);
  });

  it('an older flexible habit keeps its earlier slot', () => {
    const [r] = both([old]);
    expect(r.list!).toBeLessThan(PIN);
    expect(r.grid).toBe(r.list);
  });

  it.each([
    ['fixed', habit(idAt(ISO, 'f'), { fixedTime24: '10:30' })],
    ['magnet', { ...linked('m', 'dhuhr', 'after'), id: idAt(ISO, 'm') }],
    ['completed', habit(idAt(ISO, 'd'), { completedDates: [ISO] })],
  ])('%s habits are not pinned', (_name, h) => {
    // Same day, but an id with no timestamp: the slot must be identical.
    const [pinned] = both([h]);
    const [plain] = both([{ ...h, id: 'hab_plain' }]);
    expect([pinned.list, pinned.grid]).toEqual([plain.list, plain.grid]);
  });

  it('non-timestamp ids are not treated as new', () => {
    const [r] = both([habit('hab_water')]);
    expect(r.list!).toBeLessThan(PIN);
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
