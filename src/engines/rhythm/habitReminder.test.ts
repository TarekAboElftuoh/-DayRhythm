import { describe, it, expect } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { habitPlacementsToBlocks } from '../../app/habitUpcoming';
import { buildHabitPayload, formFieldsFromHabit } from '../../components/dashboard/habitForm/habitPayload';
import { buildGridStructure } from '../../components/timeline/timeGridLayout';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { buildHabitMovePatch } from './habitMovePatch';
import { resolvePinnedSlots } from './habitPriority';
import { reminderLabelAr } from './habitReminder';
import { isHabitTimingChanged } from './habitYearCheck';
import { ISO, linked, plan, prayers, profile } from './magnetFixtures.test-helpers';
import { groupReminderPins, pinExtraLabel } from './reminderPins';
import { buildDayTimelineModel } from './timelineBuilder';
import { rankUpNext } from './upNextRank';

const fixed = (id: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'duha', durationMin: 25, completedDates: [], fixedTime24: '09:00', ...extra,
});
const bell = (id: string, extra: Partial<DynamicHabit> = {}) => fixed(id, { reminderOnly: true, ...extra });
const model = (habits: DynamicHabit[]) =>
  buildDayTimelineModel({ prayers, plan, profile, habits, todayIso: ISO, weekday: 2 });
const slotsOf = (habits: DynamicHabit[]) =>
  resolvePinnedSlots({ habits, todayIso: ISO, weekday: 2, prayers, plan, profile });

describe('reminder-only habit', () => {
  it('converts both ways keeping durationMin, link and id', () => {
    const habit = linked('h', 'dhuhr', 'after', { durationMin: 25 });
    const save = (h: DynamicHabit, reminderOnly: boolean) =>
      sanitizeDynamicHabit({ ...h, ...buildHabitPayload({ ...formFieldsFromHabit(h, ISO), reminderOnly }), reminderOnly });
    const on = save(habit, true);
    expect(on).toMatchObject({ id: 'h', reminderOnly: true, durationMin: 25, magnet: habit.magnet });
    expect(buildHabitPayload({ ...formFieldsFromHabit(on, ISO), reminderOnly: false })).toMatchObject({ reminderOnly: false });
    expect(save(on, false)).toMatchObject({ durationMin: 25, magnet: habit.magnet });
    expect(save(on, false).reminderOnly).toBeUndefined();
    // Turning it back into a timed habit runs the conflict check.
    expect(isHabitTimingChanged(on, habit)).toBe(true);
  });

  it('keeps the stored duration when its pin is moved', () => {
    const habit = bell('h');
    for (const scope of ['today', 'permanent'] as const) {
      const patch = buildHabitMovePatch(habit, scope, { startMin: 601, durationMin: 1, mode: 'move', suggestedAnchor: 'duha' }, ISO);
      expect(patch.durationMin).toBe(25);
      expect(patch.dailyOverrides?.[ISO]?.durationMin).toBeUndefined();
    }
  });

  it('counts as 0 minutes before its anchor', () => {
    const timed = slotsOf([linked('h', 'dhuhr', 'before')]).get('h')!;
    const point = slotsOf([linked('h', 'dhuhr', 'before', { reminderOnly: true })]).get('h')!;
    expect(point).toMatchObject({ startMin: timed.endMin, endMin: timed.endMin, blocked: null });
  });

  it('is still silent inside prayer', () => {
    expect(slotsOf([bell('h', { fixedTime24: '12:05' })]).get('h')?.blocked?.kind).toBe('prayer');
  });

  it('reserves no time and no column, and pushes nothing', () => {
    const timed = fixed('timed');
    const flex: DynamicHabit = { id: 'flex', title: 'flex', status: 'active', anchor: 'any-free-slot', durationMin: 20, completedDates: [] };
    const without = model([timed, flex]);
    const withBell = model([bell('r1'), timed, flex, bell('r2', { fixedTime24: '09:10' })]);
    const startOf = (m: typeof without, id: string) => m.placedBlocks.find((p) => p.habitId === id)?.startMin;
    expect(startOf(withBell, 'timed')).toBe(startOf(without, 'timed'));
    expect(startOf(withBell, 'flex')).toBe(startOf(without, 'flex'));
    expect(withBell.placedBlocks.find((p) => p.habitId === 'r2')).toMatchObject({ startMin: 550, durationMin: 0 });
    expect(buildGridStructure(withBell.lockedBlocks, withBell.placedBlocks, {}))
      .toEqual(buildGridStructure(without.lockedBlocks, without.placedBlocks, {}));
  });

  it('merges same-minute pins with +1', () => {
    const groups = groupReminderPins(model([bell('r1'), bell('r2'), bell('r3', { fixedTime24: '09:30' }), fixed('t')]).placedBlocks);
    expect(groups.map((g) => [g.startMin, g.items.length, pinExtraLabel(g.items.length)])).toEqual([[540, 2, '+1'], [570, 1, '']]);
  });

  it('is a point in Up Next: gone after its minute', () => {
    const habit = bell('r1');
    const [block] = habitPlacementsToBlocks([{
      habit, dueToday: true, completedToday: false, isFallbackSlot: false, isFlexibleUnplaced: false,
      slot: { startMin: 540, endMin: 540, time24: '09:00', windowLabel: '' },
    }], ISO);
    expect(block.durationMin).toBe(0);
    expect(rankUpNext([{ kind: 'habit', block }], 539).main).not.toBeNull();
    expect(rankUpNext([{ kind: 'habit', block }], 540).main).toBeNull();
  });

  it('labels the list row with the time only', () => {
    expect(reminderLabelAr(255)).toBe('🔔 تذكير · 04:15 ص');
  });
});
