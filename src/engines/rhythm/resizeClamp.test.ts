import { describe, it, expect } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { resolveMoveClamped, type LockedInterval } from '../../components/timeline/timelineCollision';
import { computeDragDisplacement } from '../../components/timeline/timeGridLayout';
import { createDragSession } from '../../components/timeline/timelineDragTypes';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { wallsFor } from './gridWalls';
import { buildHabitMovePatch } from './habitMovePatch';
import { resolvePinnedSlots } from './habitPriority';
import { exactSlot, resolveResizeClamped } from './resizeClamp';
import { ISO, linked, plan, prayers, profile } from './magnetFixtures.test-helpers';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from './timelineTypes';

const TOMORROW = '2026-12-02';

/** Seeded, so a failure repeats. */
function rng(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const slotsOn = (habits: DynamicHabit[], todayIso = ISO, dayPlan = plan) =>
  resolvePinnedSlots({ habits, todayIso, weekday: todayIso === ISO ? 2 : 3, prayers, plan: dayPlan, profile });

const placed = (id: string, startMin: number, durationMin: number, habit: Partial<DynamicHabit> = {}): DayTimelinePlacedItem => ({
  id: `placed_habit_${id}`, kind: 'habit', sourceId: id, title: id, emoji: '📌', startMin, durationMin,
  endMin: startMin + durationMin, completed: false, energyCategory: 'light', habitId: id,
  habit: { id, title: id, status: 'active', anchor: 'duha', durationMin, completedDates: [], ...habit },
});

describe('resize hard stop', () => {
  it('stops on the exact minute of the nearest wall, whatever the walls are', () => {
    const next = rng(7);
    for (let run = 0; run < 500; run++) {
      const start = Math.floor(next() * 900);
      const walls: LockedInterval[] = Array.from({ length: 3 }, () => {
        const s = start + 1 + Math.floor(next() * 400);
        return { start: s, end: s + 1 + Math.floor(next() * 30) };
      }).sort((a, b) => a.start - b.start);
      const res = resolveResizeClamped(start, 480, 30, walls, 5, 1);
      expect(start + res.durationMin).toBe(Math.min(walls[0].start, start + 480));
      // Short of the wall it still magnets to 5 min and never crosses it.
      const raw = next() * 480;
      const free = resolveResizeClamped(start, raw, 30, walls, 5, 1);
      expect(start + free.durationMin).toBeLessThanOrEqual(walls[0].start);
      // The commit pass (1-min steps) changes nothing: no snap back, no rounding down.
      expect(resolveResizeClamped(start, free.durationMin, free.durationMin, walls, 1, 1).durationMin).toBe(free.durationMin);
    }
  });

  it('never moves an off-grid start, and keeps a 1-min habit at 1 min', () => {
    const item = placed('a', 613, 1);
    const session = createDragSession(1, null, 0, item, 'resize', true, []);
    expect([session.initialStartMin, session.initialDurationMin, session.minDurationMin]).toEqual([613, 1, 1]);
    expect(resolveResizeClamped(613, 1, 1, [], 5, 1).durationMin).toBe(1);
    expect(exactSlot(item, { startMin: 613, durationMin: 8 })).toEqual({ startMin: 613, durationMin: 8, mode: 'resize' });
  });

  it('lets a move touch an exact 1-minute edge', () => {
    const walls = [{ start: 718, end: 747 }];
    expect(resolveMoveClamped(700, 30, 600, walls, 5, 600, 15).startMin).toBe(688);
    expect(resolveMoveClamped(747, 30, 900, walls, 1, 900, 0).startMin).toBe(747);
  });
});

describe('walls of a dragged habit', () => {
  const model = {
    placedBlocks: [
      placed('me', 600, 20, { fixedTime24: '10:00' }),
      placed('fixed', 640, 20, { fixedTime24: '10:40', lockMerge: true }),
      placed('flex', 625, 10),
      placed('bell', 630, 0, { fixedTime24: '10:30', reminderOnly: true }),
    ],
    hardIntervals: [{ kind: 'suhoor' as const, startMin: 200, endMin: 270, reasonAr: '' }],
  };
  const prayer = [{ id: 'p', kind: 'prayer', startMin: 718, endMin: 747 }] as DayTimelineLockedBlock[];

  it('are prayers, Suhoor and exclusive pinned habits; flexible habits and reminders are not', () => {
    expect(wallsFor(model.placedBlocks[0], model, prayer)).toEqual([
      { start: 200, end: 270 }, { start: 640, end: 660 }, { start: 718, end: 747 },
    ]);
  });

  it('open Suhoor to a habit allowed into it', () => {
    const allowed = placed('me', 600, 20, { suhoorPolicy: 'allow' });
    expect(wallsFor(allowed, model, prayer).some((w) => w.start === 200)).toBe(false);
  });

  it('push flexible siblings to the exact minute, never onto a wall', () => {
    const walls = wallsFor(model.placedBlocks[0], model, prayer);
    const pushed = computeDragDisplacement('placed_habit_me', 620, 7, [placed('flex', 625, 13)], prayer, walls);
    expect(pushed.map((d) => d.startMin)).toEqual([627]);
  });
});

describe('linked habit: resize keeps the link, move unlinks for today', () => {
  const after = linked('after', 'dhuhr', 'after');
  const before = linked('before', 'dhuhr', 'before', { magnet: { period: 'dhuhr', edge: 'before', offsetMin: 10 } });
  const apply = (habit: DynamicHabit, scope: 'today' | 'permanent', startMin: number, durationMin: number, mode: 'move' | 'resize') =>
    sanitizeDynamicHabit({ ...habit, magnet: habit.magnet, ...buildHabitMovePatch(habit, scope, { startMin, durationMin, mode, suggestedAnchor: 'duha' }, ISO) });

  it.each([after, before])('today resize keeps the $id link on its live edge', (habit) => {
    const old = slotsOn([habit]).get(habit.id)!;
    const next = apply(habit, 'today', old.startMin, 17, 'resize');
    expect(next.magnet).toEqual(habit.magnet);
    const startMin = habit.magnet?.edge === 'before' ? old.endMin - 17 : old.startMin;
    expect(slotsOn([next]).get(habit.id)).toMatchObject({ tier: 'linked', startMin, endMin: startMin + 17, blocked: null });
  });

  it.each([after, before])('a permanent resize of $id keeps the magnet and the start', (habit) => {
    const old = slotsOn([habit]).get(habit.id)!;
    const patch = buildHabitMovePatch(habit, 'permanent', { startMin: old.startMin, durationMin: 17, mode: 'resize', suggestedAnchor: 'duha' }, ISO);
    expect(patch.fixedTime24).toBeUndefined();
    expect(slotsOn([{ ...habit, ...patch }]).get(habit.id)).toMatchObject({ tier: 'linked', startMin: old.startMin });
  });

  it('keeps the stack order behind a resized habit', () => {
    const first = linked('first', 'dhuhr', 'after');
    const second = linked('second', 'dhuhr', 'after');
    const start = slotsOn([first, second]).get('first')!.startMin;
    const shorter = apply(first, 'today', start, 7, 'resize');
    expect(slotsOn([shorter, second]).get('second')).toMatchObject({ startMin: start + 7, blocked: null });
  });

  const range = linked('range', 'dhuhr', 'after', { magnet: { period: 'dhuhr', edge: 'after', untilPeriod: 'asr' } });

  it.each([
    { start: 750, duration: 20, expected: [740, 760] },
    { start: 730, duration: 20, expected: [740, 760] },
    { start: 900, duration: 20, expected: [740, 760] },
    { start: 750, duration: 180, expected: [740, 910] },
  ])('keeps a today resize of $duration min from $start inside both magnets', ({ start, duration, expected }) => {
    const resized = apply(range, 'today', start, duration, 'resize');
    expect(resized.magnet).toEqual(range.magnet);
    expect(slotsOn([resized]).get(range.id)).toMatchObject({
      tier: 'linked', startMin: expected[0], endMin: expected[1], blocked: null,
    });
    expect(slotsOn([resized], TOMORROW).get(range.id)).toMatchObject({ startMin: 740, endMin: 910, blocked: null });
  });

  it.each([5, 20])('fits or clamps a %i min resize when a nap leaves a 5 min gap', (duration) => {
    const resized = apply(range, 'today', 740, duration, 'resize');
    const nap = { ...plan, qailulahStartMin: 740, qailulahDurationMin: 165 };
    expect(slotsOn([resized], ISO, nap).get(range.id)).toMatchObject({ startMin: 905, endMin: 910, blocked: null });
  });

  it('requires five free minutes for a range', () => {
    const resized = apply(range, 'today', 740, 1, 'resize');
    const nap = { ...plan, qailulahStartMin: 740, qailulahDurationMin: 169 };
    expect(slotsOn([resized], ISO, nap).get(range.id)).toMatchObject({ blocked: { kind: 'nap' } });
  });

  it('move unlinks for today only and clears the done mark so it can ring again', () => {
    const done = { ...after, completedDates: [ISO] };
    const moved = apply(done, 'today', 803, 15, 'move');
    expect(moved.magnet).toEqual(after.magnet);
    expect(moved.completedDates).toEqual([]);
    expect(slotsOn([moved]).get('after')).toMatchObject({ tier: 'moved', startMin: 803 });
    expect(slotsOn([moved], TOMORROW).get('after')?.tier).toBe('linked');
  });

  it('a resize leaves the done mark alone', () => {
    const done = { ...after, completedDates: [ISO] };
    expect(apply(done, 'today', slotsOn([after]).get('after')!.startMin, 20, 'resize').completedDates).toEqual([ISO]);
  });
});
