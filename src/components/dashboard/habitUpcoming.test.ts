import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DynamicHabit, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { groupHabitsForDisplay } from '../../engines/rhythm/habitUpcoming';
import { createSanitizedHabit, buildPatchedHabit } from '../../app/habitHandlerHelpers';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { buildHabitPayload, formFieldsFromHabit } from './habitForm/habitPayload';
import { HabitsSection } from './HabitsSection';
import { HabitLaterList } from './HabitLaterList';
import { HabitCadencePicker } from './habitForm/HabitCadencePicker';

const sunday = '2026-12-20';
function row(fields: Partial<DynamicHabit> = {}, dueToday = false): ResolvedHabitPlacement {
  return {
    habit: {
      id: 'habit', title: 'مراجعة', status: 'active', cadence: 'weekly', daysOfWeek: [2],
      anchor: 'after-wake', durationMin: 10, completedDates: [], ...fields,
    },
    dueToday, completedToday: false, slot: null, isFallbackSlot: false, isFlexibleUnplaced: false,
  };
}

describe('habit visibility', () => {
  it.each(['daily', 'weekly', 'biweekly', 'monthly'] as const)('lead selector for %s', (habitCadence) => {
    const html = renderToStaticMarkup(createElement(HabitCadencePicker, {
      habitCadence, habitDaysOfWeek: [2], habitDayOfMonth: 1, habitBiweeklyStartIso: sunday,
      habitIntervalDays: 30, habitIntervalStartIso: sunday, upcomingLeadDays: 2,
      setHabitCadence() {}, setHabitDaysOfWeek() {}, setHabitIntervalDays() {}, setUpcomingLeadDays() {},
    }));
    if (habitCadence === 'daily') {
      expect(html).not.toContain('إظهار العادة');
      return;
    }
    const strip = html.split('إظهار العادة')[1];
    expect(strip.match(/<button/g)).toHaveLength(5);
    expect(strip).toMatch(/aria-pressed="true"[^>]*><bdi dir="ltr">2</);
  });

  it.each([
    [undefined, 2, true], [undefined, 3, false], [1, 1, true], [1, 2, false], [3, 3, true], [3, 4, false],
  ] as const)('lead %s, weekday %i, visible %s', (upcomingLeadDays, day, visible) => {
    const item = row({ upcomingLeadDays, daysOfWeek: [day] });
    expect(groupHabitsForDisplay([item], sunday)).toEqual({
      today: [], upcoming: visible ? [{ habit: item.habit, days: day }] : [], later: visible ? [] : [item.habit],
    });
  });

  it('keeps due, paused and daily rows in place even with another occurrence tomorrow', () => {
    const items = [row({ daysOfWeek: [0, 1] }, true), row({ daysOfWeek: [0] }), row({ cadence: 'daily' })];
    expect(groupHabitsForDisplay(items, sunday)).toEqual({ today: items, upcoming: [], later: [] });
  });

  it('respects alternating weeks, interval dates and nearest occurrence order', () => {
    const later = row({ cadence: 'biweekly', biweeklyStartIso: '2026-12-08' });
    const off = row({ cadence: 'biweekly', biweeklyStartIso: '2026-12-15' });
    const first = row({ cadence: 'monthly', intervalDays: 30, intervalStartIso: '2026-11-21' });
    expect(groupHabitsForDisplay([later, off, first], sunday).upcoming).toEqual([
      { habit: first.habit, days: 1 }, { habit: later.habit, days: 2 },
    ]);
  });

  it('uses the final day of a short month', () => {
    const item = row({ cadence: 'monthly', dayOfMonth: 31 });
    expect(groupHabitsForDisplay([item], '2027-02-26').upcoming[0]?.days).toBe(2);
  });

  it('saves, edits and restores lead days, clearing them on daily conversion', () => {
    const fields = formFieldsFromHabit(row({ upcomingLeadDays: 5 }).habit, sunday);
    const input = { ...buildHabitPayload(fields), title: 'مراجعة', status: 'active' } as const;
    const created = createSanitizedHabit(input);
    expect(created.upcomingLeadDays).toBe(5);
    const changed = buildPatchedHabit(created, { ...input, upcomingLeadDays: 3 }, sunday);
    const restored = sanitizeDynamicHabit(JSON.parse(JSON.stringify(changed)));
    expect(formFieldsFromHabit(restored, sunday).upcomingLeadDays).toBe(3);
    expect(buildPatchedHabit(restored, { ...input, cadence: 'daily' }, sunday).upcomingLeadDays).toBeUndefined();
  });

  const render = (resolvedHabits: ResolvedHabitPlacement[]) => renderToStaticMarkup(
    createElement(HabitsSection, {
      language: 'ar', todayIso: sunday, resolvedHabits, canAddHabit: false, canUpdateHabit: false,
      canToggleHabitStatus: false, cardSurface: '', wakeMin: 360, showPlannedHabits: false,
      setShowPlannedHabits() {}, onOpenNewHabitModal() {}, onOpenEditHabitModal() {},
    }),
  );

  it('keeps distant habits behind a collapsed toggle', () => {
    expect(render([])).not.toContain('مجدولة لاحقاً');
    const html = render([row({ daysOfWeek: [4] })]);
    expect(html).toMatch(/aria-expanded="false"[^>]*><span>مجدولة لاحقاً \(<bdi dir="ltr">1</);
    expect(html).not.toContain('قادم');
    expect(html).not.toContain('مراجعة');
  });

  it('offers a 44px edit button for each habit once the toggle is open', () => {
    const list = (canUpdateHabit: boolean) => renderToStaticMarkup(createElement(HabitLaterList, {
      habits: [row().habit], canUpdateHabit, onEdit() {}, defaultOpen: true,
    }));
    expect(list(true)).toContain('aria-label="تعديل مراجعة"');
    expect(list(true)).toContain('size-[44px]');
    expect(list(false)).not.toContain('تعديل');
  });

  it('renders a single upcoming row with a due indicator', () => {
    const html = render([row()]);
    expect(html).toContain('>قادم</h3>');
    expect(html).toContain('بعد يومين');
    expect(html.match(/مراجعة/g)).toHaveLength(1);
  });
});
