import { describe, it, expect } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { applyHabitActions } from '../../app/applyHabitActions';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { buildHabitPayload, formFieldsFromHabit } from '../../components/dashboard/habitForm/habitPayload';
import { computeDragDisplacement } from '../../components/timeline/timeGridLayout';
import { mergedFlexiblePartners, overlapPartnerIds, wallsFor } from './gridWalls';
import { buildHabitMovePatch } from './habitMovePatch';
import { canOverlap, dropFromOverlapPairs } from './habitOverlap';
import { resolvePinnedSlots } from './habitPriority';
import { ISO, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { buildDayTimelineModel } from './timelineBuilder';
import type { DayTimelinePlacedItem } from './timelineTypes';

const fixed = (id: string, fixedTime24: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'duha', durationMin: 30, completedDates: [], fixedTime24, ...extra,
});
const slotsOf = (habits: DynamicHabit[]) =>
  resolvePinnedSlots({ habits, todayIso: ISO, weekday: 2, prayers, plan, profile });
const item = (habit: DynamicHabit, startMin: number): DayTimelinePlacedItem => ({
  id: habit.id, kind: 'habit', sourceId: habit.id, title: habit.id, emoji: '📌', startMin, durationMin: 30,
  endMin: startMin + 30, completed: false, energyCategory: 'light', habit,
});

const a = fixed('a', '09:00');
const b = fixed('b', '09:05');
const c = fixed('c', '09:10');
const d = fixed('d', '09:15');
const lock = (h: DynamicHabit): DynamicHabit => ({ ...h, lockMerge: true });

describe('merging up to three habits', () => {
  it('places three in the same minutes and refuses a fourth', () => {
    const slots = slotsOf([a, b, c, d]);
    expect(['a', 'b', 'c'].map((id) => slots.get(id)?.blocked)).toEqual([null, null, null]);
    expect(slots.get('d')?.blocked?.reasonAr).toContain('الحد 3 عادات');
  });

  it('takes a later habit that only meets one of them at a time', () => {
    const late = fixed('d', '09:36');
    expect(slotsOf([a, b, c, late]).get('d')?.blocked).toBeNull();
  });

  it('walls only the minutes already holding three', () => {
    const three = [item(a, 540), item(b, 545), item(c, 550)];
    expect(wallsFor(item(d, 700), { placedBlocks: three }, [])).toEqual([{ start: 550, end: 570 }]);
    expect(wallsFor(item(d, 700), { placedBlocks: three.slice(0, 2) }, [])).toEqual([]);
  });

  it('never opens prayer or sleep', () => {
    for (const time of ['12:00', '23:30']) {
      const kinds = [...slotsOf([fixed('a', time), fixed('b', time)]).values()].map((s) => s.blocked?.kind);
      expect(kinds).toEqual(time === '12:00' ? ['prayer', 'prayer'] : ['sleep', 'sleep']);
    }
  });
});

describe('lockMerge', () => {
  it('blocks in both directions in the scheduler', () => {
    for (const pair of [[lock(a), b], [a, lock(b)]]) {
      expect(slotsOf(pair).get('b')?.blocked?.reasonAr).toBe('يتداخل مع «a» (لا يسمح بالتداخل)');
    }
  });

  it('blocks in both directions on the grid', () => {
    // Dragging onto a locked habit, and dragging a locked habit onto another.
    for (const [dragged, target] of [[a, lock(b)], [lock(a), b]]) {
      const placed = [item(dragged, 540), item(target, 600)];
      expect(wallsFor(placed[0], { placedBlocks: placed }, [])).toEqual([{ start: 600, end: 630 }]);
      expect(overlapPartnerIds(placed[0], placed).size).toBe(0);
    }
    // A locked flexible card is pushed out of the way instead.
    const flex = lock({ ...b, fixedTime24: undefined });
    const placed = [item(a, 540), item(flex, 600)];
    expect(computeDragDisplacement('a', 600, 30, placed, [], [], overlapPartnerIds(placed[0], placed)))
      .toMatchObject([{ item: { id: 'b' }, startMin: 630 }]);
  });

  it('never pushes an exclusive card onto a merge partner that stays', () => {
    const dragged = item(a, 400);
    const partner = item(b, 630);
    const exclusive = item(lock({ ...c, fixedTime24: undefined }), 600);
    const placed = [dragged, partner, exclusive];
    const pushed = computeDragDisplacement('a', 600, 30, placed, [], [], overlapPartnerIds(dragged, placed));
    expect(pushed).toMatchObject([{ item: { id: 'c' }, startMin: 660 }]);
  });

  it('is absent, and so mergeable, on habits saved before it existed', () => {
    const old = sanitizeDynamicHabit(a);
    expect(old).not.toHaveProperty('lockMerge');
    expect(sanitizeDynamicHabit({ ...a, lockMerge: 'yes' } as never)).not.toHaveProperty('lockMerge');
    expect(canOverlap(old, b)).toBe(true);
  });

  it('survives save and reload, and can be turned off from the form', () => {
    const saved = sanitizeDynamicHabit(JSON.parse(JSON.stringify(sanitizeDynamicHabit(lock(a)))));
    expect(saved.lockMerge).toBe(true);
    const form = formFieldsFromHabit(saved, ISO);
    expect(form.lockMerge).toBe(true);
    expect(sanitizeDynamicHabit({ ...saved, ...buildHabitPayload({ ...form, lockMerge: false }) })).not.toHaveProperty('lockMerge');
  });
});

describe('dropping onto a flexible habit', () => {
  const flex: DynamicHabit = { id: 'f', title: 'f', status: 'active', anchor: 'duha', durationMin: 30, completedDates: [] };
  const build = (habits: DynamicHabit[]) =>
    buildDayTimelineModel({ habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions });
  const moveToday = (habit: DynamicHabit, startMin: number): DynamicHabit => ({
    ...habit,
    ...buildHabitMovePatch(habit, 'today', { startMin, durationMin: 30, suggestedAnchor: habit.anchor, mode: 'move' }, ISO),
  });

  it('stays merged because the drop also pins the target', () => {
    const dragged = fixed('a', '16:00');
    const model = build([dragged, flex]);
    const target = model.placedBlocks.find((p) => p.habitId === 'f')!;
    const source = model.placedBlocks.find((p) => p.habitId === 'a')!;
    const partners = mergedFlexiblePartners(source, { startMin: target.startMin, durationMin: 30 }, model.placedBlocks);
    expect(partners.map((p) => p.habitId)).toEqual(['f']);

    const after = build([moveToday(dragged, target.startMin), moveToday(flex, target.startMin)]);
    expect(after.placedBlocks.filter((p) => p.kind === 'habit').map((p) => p.startMin)).toEqual([target.startMin, target.startMin]);
  });

  it('pins nothing for an exclusive habit', () => {
    const placed = [item(lock(a), 400), item(flex, 600)];
    expect(mergedFlexiblePartners(placed[0], { startMin: 600, durationMin: 30 }, placed)).toEqual([]);
  });
});

describe('legacy pair permissions', () => {
  it('cleans the id out of old pairs on delete', () => {
    const paired = [{ ...a, allowOverlapWith: ['b'] }, { ...b, allowOverlapWith: ['a'] }];
    expect(dropFromOverlapPairs([paired[1]], 'a')[0].allowOverlapWith).toBeUndefined();
    const { next } = applyHabitActions(paired, [{ operation: 'remove', habitId: 'a', title: 'a' }], ISO);
    expect(next.map((h) => [h.id, h.allowOverlapWith])).toEqual([['b', undefined]]);
  });
});
