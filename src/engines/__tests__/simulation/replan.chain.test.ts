/** Replan after replan, then undo in reverse; rapid edit and undo/redo chains. */
import { describe, expect, it } from 'vitest';
import { buildCascadeTaskPatches, planCascadeReplan } from '../../rhythm/cascadeReplan';
import { shiftTasksToday } from '../../rhythm/deferToday';
import { selectTimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { applyTaskPatchesBatch, toDoc } from '../../../components/dashboard/dayTaskModel';
import type { DayTask } from '../../../types/dayrhythm';
import { dayOf, seeded, task, TZ } from './fixtures.test-helpers';

const ISO = '2026-03-03';
const d = dayOf(ISO);
const schedule = (list: DayTask[]) => list.map((t) =>
  [t.id, t.scheduledDate, t.scheduledTime, t.prayerAnchor, t.rolledOver, t.deferredFrom]);
const start: DayTask[] = [
  task('plain', { scheduledDate: ISO, scheduledTime: '09:00', durationMin: 30 }),
  task('anchored', { scheduledDate: ISO, prayerAnchor: { ref: 'dhuhr', edge: 'after', offsetMin: 45 }, durationMin: 20 }),
  task('rolled', { scheduledDate: ISO, scheduledTime: '10:00', durationMin: 20, rolledOver: true }),
  task('series', { scheduledDate: ISO, scheduledTime: '16:00', durationMin: 25, recurrence: { freq: 'daily', interval: 1 } }),
  task('late', { scheduledDate: ISO, scheduledTime: '21:00', durationMin: 60 }),
];

function replan(list: DayTask[], nowMin: number, shiftMin: number) {
  const model = buildDayTimelineModel({
    prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: ISO, timeZone: TZ, nowMin,
    dayTasks: selectTimedDayTasksOn(list, ISO, 'keep_time', { prayers: d.prayers, profile: d.profile, weekday: d.weekday }),
  });
  const plan = planCascadeReplan({
    placedBlocks: model.placedBlocks, lockedBlocks: model.lockedBlocks, nowMin, shiftMin,
    bedtimeMin: d.plan.bedtimeMin, wakeMin: d.plan.dayStartMin, todayIso: ISO,
  });
  return shiftTasksToday(list, buildCascadeTaskPatches(plan, { todayIso: ISO }), ISO);
}

describe('chained replans', () => {
  it('undoing in reverse order restores every schedule field', () => {
    let list = start;
    const stack: ReturnType<typeof replan>['undo'][] = [];
    const seen = [schedule(list)];
    for (const [nowMin, shiftMin] of [[480, 30], [520, 5], [700, 120], [900, 60]]) {
      const { patches, undo } = replan(list, nowMin, shiftMin);
      list = applyTaskPatchesBatch(list, patches, 2000 + nowMin).nextAll;
      stack.push(undo);
      seen.push(schedule(list));
    }
    expect(seen.at(-1)).not.toEqual(seen[0]);
    while (stack.length) {
      seen.pop();
      list = applyTaskPatchesBatch(list, stack.pop()!, 9000 + stack.length).nextAll;
      expect(schedule(list)).toEqual(seen.at(-1));
    }
  });
});

describe('rapid edit and undo/redo chains', () => {
  it('returns to each earlier state with a clock that only moves forward', () => {
    const rnd = seeded(3);
    let list = start;
    const content = (l: DayTask[]) => l.map((t) => ({ ...toDoc(t), updatedAtMs: 0 }));
    const history = [list];
    for (let i = 0; i < 50; i++) {
      const id = start[Math.floor(rnd() * start.length)].id;
      list = applyTaskPatchesBatch(list, [{ id, changes: { title: `e${i}`, scheduledTime: i % 2 ? '11:00' : undefined } }], 100).nextAll;
      history.push(list);
    }
    const restore = (target: DayTask[]) => {
      const before = list;
      list = applyTaskPatchesBatch(list, target.map((t) => ({
        id: t.id, changes: { title: t.title, scheduledTime: t.scheduledTime },
      })), 100).nextAll;
      list.forEach((t, i) => expect(t.updatedAtMs).toBeGreaterThan(before[i].updatedAtMs));
      expect(content(list)).toEqual(content(target));
    };
    for (let i = history.length - 2; i >= 0; i -= 7) restore(history[i]);
    for (let i = 1; i < history.length; i += 9) restore(history[i]);
  });
});
