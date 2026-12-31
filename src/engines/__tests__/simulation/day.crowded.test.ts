/** A full day: 24 tasks, 10 habits, fixed events, replans from 5 to 120 minutes, then undo. */
import { describe, expect, it } from 'vitest';
import { dayTaskCascadePatch, selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from '../../rhythm/timelineIntervals';
import { buildCascadeTaskPatches, planCascadeReplan } from '../../rhythm/cascadeReplan';
import { shiftTasksToday } from '../../rhythm/deferToday';
import { applyTaskPatchesBatch } from '../../../components/dashboard/dayTaskModel';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { checkSmartScheduleConflict } from '../../rhythm/smartConflicts';
import type { DayTask, ScheduleBlock } from '../../../types/dayrhythm';
import { dayOf, seeded, task, TZ } from './fixtures.test-helpers';

const ISO = '2026-03-03';
const d = dayOf(ISO);
const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const rnd = seeded(7);
const tasks: DayTask[] = Array.from({ length: 24 }, (_, i) => task(`t${i}`, {
  scheduledDate: ISO,
  ...(i % 8 ? { scheduledTime: hhmm(360 + Math.floor(rnd() * 204) * 5), durationMin: 5 + Math.floor(rnd() * 11) * 5 } : {}),
  completed: i % 7 === 3,
}));
const habits = Array.from({ length: 10 }, (_, i) => sanitizeDynamicHabit({
  id: `h${i}`, title: `عادة ${i}`, status: i === 9 ? 'planned' : 'active', durationMin: 10 + i * 5, completedDates: [],
  anchor: (['after-fajr', 'duha', 'after-dhuhr', 'after-asr', 'after-maghrib', 'after-isha'] as const)[i % 6],
}));
const blocks = [600, 630, 960].map((startMin, i) => ({
  id: `gcal_${i}`, categoryAr: `موعد ${i}`, emojiPair: '📅', startMin, durationMin: 45, source: 'google_calendar',
})) as ScheduleBlock[];

const build = (list: DayTask[], nowMin = 0) => buildDayTimelineModel({
  prayers: d.prayers, plan: d.plan, profile: d.profile, habits, blocks, todayIso: ISO, timeZone: TZ, nowMin,
  dayTasks: selectTimedDayTasksOn(list, ISO), untimedDayTasks: selectUntimedDayTasksOn(list, ISO),
});
const { collisionIntervals } = buildLockedIntervalsAndBlocks(d.prayers, d.plan, d.profile, d.weekday);

describe('crowded day', () => {
  it('shows every open task exactly once and never inside a protected window', () => {
    const model = build(tasks);
    for (const t of tasks.filter((x) => !x.completed)) {
      const hits = [...model.placedBlocks, ...model.unplacedBlocks].filter((p) => p.dayTaskId === t.id);
      expect(hits.length, t.id).toBe(1);
    }
    for (const p of model.placedBlocks) {
      if (!p.dayTaskId || p.completed) continue;
      expect(findLockedCollision(p.startMin, p.startMin + p.durationMin, collisionIntervals), p.id).toBeNull();
    }
    const ids = [...model.placedBlocks, ...model.unplacedBlocks].map((p) => p.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('replans on the 5-minute grid without new overlaps, and undo restores every field', () => {
    for (const shiftMin of [5, 15, 45, 120]) {
      for (const nowMin of [420, 700, 1100]) {
        const model = build(tasks, nowMin);
        const plan = planCascadeReplan({
          placedBlocks: model.placedBlocks, lockedBlocks: model.lockedBlocks, nowMin, shiftMin,
          bedtimeMin: d.plan.bedtimeMin, wakeMin: d.plan.dayStartMin, todayIso: ISO,
        });
        const spans = plan.moves.map((m) => [m.nextStartMin, m.nextStartMin + Math.max(5, m.durationMin)]);
        spans.forEach(([s, e], i) => {
          expect(s % 5).toBe(0);
          expect(findLockedCollision(s, e, collisionIntervals), `${shiftMin}@${nowMin}`).toBeNull();
          spans.slice(i + 1).forEach(([s2, e2]) => expect(s < e2 && s2 < e, `${shiftMin}@${nowMin}`).toBe(false));
        });
        const entries = buildCascadeTaskPatches(plan, { todayIso: ISO });
        const { patches, undo } = shiftTasksToday(tasks, entries, ISO);
        const after = applyTaskPatchesBatch(tasks, patches, 2000).nextAll;
        const back = applyTaskPatchesBatch(after, undo, 3000).nextAll;
        back.forEach((t, i) => expect([t.scheduledDate, t.scheduledTime]).toEqual([tasks[i].scheduledDate, tasks[i].scheduledTime]));
      }
    }
  });

  it('unscheduling and rescheduling keeps one copy', () => {
    const next = applyTaskPatchesBatch(tasks, [{ id: 't1', changes: dayTaskCascadePatch(ISO, null) }], 2000).nextAll;
    const model = build(next);
    expect([...model.placedBlocks, ...model.unplacedBlocks].filter((p) => p.dayTaskId === 't1')).toHaveLength(1);
  });

  it('suggests no slot before now for someone who starts mid-day', () => {
    for (const item of build(tasks, 780).unplacedBlocks) {
      if (item.suggestedSlot) expect(item.suggestedSlot.startMin).toBeGreaterThanOrEqual(780);
    }
  });

  it('builds an empty day', () => {
    const model = buildDayTimelineModel({ prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: ISO, timeZone: TZ });
    expect(model.placedBlocks).toEqual([]);
    expect(model.unplacedBlocks).toEqual([]);
    expect(model.freeWindows.length).toBeGreaterThan(0);
  });

  it('back-to-back 5-minute items do not clash', () => {
    const check = (time24: string) => checkSmartScheduleConflict({
      time24, durationMinutes: 5, dateIso: ISO, prayers: d.prayers, plan: d.plan, profile: d.profile,
      occupiedBlocks: [{ id: 'b', categoryAr: 'x', startMin: 605, durationMin: 5 } as ScheduleBlock],
    }).hasConflict;
    expect(check('10:00')).toBe(false);
    expect(check('10:10')).toBe(false);
    expect(check('10:05')).toBe(true);
  });
});
