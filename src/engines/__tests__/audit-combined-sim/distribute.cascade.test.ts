/** «توزيع الكل» and the 5-120 minute shift, applied for real and rebuilt, not only planned. */
import { describe, expect, it } from 'vitest';
import { buildCascadeTaskPatches, isFlexibleCascadeItem, planCascadeReplan } from '../../rhythm/cascadeReplan';
import { dayTaskAutoPlacePatch } from '../../rhythm/dayTaskTimeline';
import { gridTaskPatch, shiftTasksToday } from '../../rhythm/deferToday';
import { buildHabitMovePatch } from '../../rhythm/habitMovePatch';
import { mayShareTime } from '../../rhythm/overlapGroups';
import { findLockedCollision } from '../../rhythm/timelineIntervals';
import { applyTaskPatchesBatch } from '../../../components/dashboard/dayTaskModel';
import { conservationProblems, holdsTime, overlaps, spanOf, wallProblems, wallsOf } from './invariants.test-helpers';
import { buildDay, makeWorld, type BuiltDay, type World } from './world.test-helpers';

/** The same writes as `handleConfirmAutoPlace`, for tasks and habits. */
function distribute(w: World, day: BuiltDay): World {
  let { tasks, habits } = w;
  for (const u of day.model.unplacedBlocks) {
    const slot = u.suggestedSlot;
    if (!slot) continue;
    if (u.dayTaskId) tasks = tasks.map((t) => (t.id === u.dayTaskId ? { ...t, ...gridTaskPatch(t, dayTaskAutoPlacePatch(w.iso, slot.time24)) } : t));
    else if (u.habit) {
      const move = { startMin: slot.startMin, durationMin: u.durationMin, suggestedAnchor: slot.suggestedAnchor ?? u.habit.anchor, mode: 'move' as const };
      habits = habits.map((h) => (h.id === u.habit!.id ? { ...h, ...buildHabitMovePatch(h, 'today', move, w.iso, 1) } : h));
    }
  }
  return { ...w, tasks, habits };
}

describe('distribute all', { timeout: 20_000 }, () => {
  it('puts every suggested item exactly where it was shown, on nothing else', () => {
    let applied = 0;
    const evicted: string[] = [];
    for (let seed = 1; seed <= 400; seed++) {
      const w = makeWorld(seed, { events: [] });
      const day = buildDay(w);
      const wanted = day.model.unplacedBlocks.filter((u) => u.suggestedSlot);
      const next = distribute(w, day);
      const after = buildDay(next);
      expect(conservationProblems(next, after), `seed ${seed}`).toEqual([]);
      expect(wallProblems(next, after), `seed ${seed}`).toEqual([]);
      const pushedOut = after.model.unplacedBlocks.filter((u) => day.model.placedBlocks.some((p) => p.kind === u.kind && p.sourceId === u.sourceId));
      evicted.push(...pushedOut.map((u) => `seed ${seed} ${u.id}: ${u.conflictReasonAr} «${u.title}»`));
      for (const u of wanted) {
        const p = after.model.placedBlocks.find((x) => x.kind === u.kind && x.sourceId === u.sourceId);
        expect([p?.startMin, p?.durationMin], `seed ${seed} ${u.id}`).toEqual([u.suggestedSlot!.startMin, u.durationMin]);
        const clash = after.model.placedBlocks.filter((x) => x !== p && holdsTime(x) && holdsTime(p!) && overlaps(spanOf(x), spanOf(p!)));
        expect(clash.map((x) => x.id), `seed ${seed} ${u.id}`).toEqual([]);
        applied += 1;
      }
    }
    expect(evicted).toEqual([]);
    expect(applied).toBeGreaterThan(500);
  });

  it('has nothing left to suggest a second time for the items it placed', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = makeWorld(seed, { events: [] });
      const day = buildDay(w);
      const placed = new Set(day.model.unplacedBlocks.filter((u) => u.suggestedSlot).map((u) => u.id));
      const again = buildDay(distribute(w, day)).model.unplacedBlocks.filter((u) => placed.has(u.id));
      expect(again.map((u) => u.id), `seed ${seed}`).toEqual([]);
    }
  });
});

describe('shift the rest of the day', { timeout: 20_000 }, () => {
  it('moves, keeps or overflows each item once, on the grid, off walls, with no new overlap; undo is exact', () => {
    let moved = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const w = makeWorld(seed);
      const day = buildDay(w);
      const { placedBlocks, lockedBlocks } = day.model;
      const walls = wallsOf(w, day);
      for (const shiftMin of [5, 30, 120]) {
        const at = `seed ${seed} shift ${shiftMin}`;
        const plan = planCascadeReplan({
          placedBlocks, lockedBlocks, nowMin: w.nowMin, shiftMin, bedtimeMin: day.plan.bedtimeMin, wakeMin: day.plan.dayStartMin, todayIso: w.iso,
        });
        const flexible = placedBlocks.filter((p) => isFlexibleCascadeItem(p) && p.startMin >= w.nowMin);
        expect(plan.moves.length + plan.overflow.length + plan.anchoredCount, at).toBe(flexible.length);
        const nextStart = new Map(plan.moves.map((m) => [m.item.id, m.nextStartMin]));
        const gone = new Set(plan.overflow.map((o) => o.item.id));
        const end = placedBlocks.filter((p) => !gone.has(p.id) && !p.habit?.reminderOnly).map((p) => spanOf({ ...p, startMin: nextStart.get(p.id) ?? p.startMin }));
        expect([...plan.moves, ...plan.overflow].filter((m) => m.item.googleEventId).map((m) => m.item.id), at).toEqual([]);
        for (const m of plan.moves) {
          const span = spanOf({ ...m.item, startMin: m.nextStartMin });
          expect(m.nextStartMin % 5, at).toBe(0);
          expect(m.nextStartMin, at).toBeGreaterThan(m.prevStartMin);
          expect(findLockedCollision(span.start, span.end, walls), `${at} ${span.id}`).toBeNull();
          // Together before with permission (or through a shared partner, by the same amount): still together.
          const kept = (id: string) => {
            const other = placedBlocks.find((p) => p.id === id)!;
            return overlaps(spanOf(other), spanOf(m.item)) &&
              (mayShareTime(other, m.item) || (nextStart.get(id) ?? 0) - other.startMin === m.nextStartMin - m.prevStartMin);
          };
          expect(end.filter((o) => o.id !== span.id && overlaps(o, span) && !kept(o.id)).map((o) => o.id), `${at} ${span.id}`).toEqual([]);
          moved += 1;
        }
        const { patches, undo } = shiftTasksToday(w.tasks, buildCascadeTaskPatches(plan, { todayIso: w.iso }), w.iso);
        const after = applyTaskPatchesBatch(w.tasks, patches, 5000).nextAll;
        const back = applyTaskPatchesBatch(after, undo, 6000).nextAll;
        const schedule = (list: World['tasks']) => list.map((t) => [t.id, t.scheduledDate, t.scheduledTime, t.rolledOver, t.durationMin]);
        expect(schedule(back), at).toEqual(schedule(w.tasks));
      }
    }
    expect(moved).toBeGreaterThan(300);
  });
});
