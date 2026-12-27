import { describe, it, expect } from 'vitest';
import {
  anchorHit, dayTaskAutoPlacePatch, dayTaskCascadePatch, dayTaskMovePatch, dayTaskPostponePatch, dayTaskUnplacePatch, nextDayTaskCompleted,
  nudgeAfterAnchor, parseDayTaskAlarmId, ringableDayTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn,
} from './dayTaskTimeline';
import type { LockedInterval } from './timelineTypes';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';
import { buildDayTimelineModel } from './timelineBuilder';

const TODAY = '2026-01-01';
const t = (over: Record<string, unknown>) => ({ id: 'a', title: 'x', completed: false, ...over }) as Parameters<typeof selectTimedDayTasksOn>[0][number];

describe('selectTimedDayTasksOn', () => {
  it('keeps only the date + a valid scheduledTime, preserves completed/emoji', () => {
    const out = selectTimedDayTasksOn([
      t({ id: '1', scheduledDate: TODAY, scheduledTime: '09:30', emoji: '📞', completed: true }),
      t({ id: '2', scheduledDate: TODAY }), // no time
      t({ id: '3', scheduledDate: '2026-01-02', scheduledTime: '10:00' }), // other day
      t({ id: '4', scheduledTime: '10:00' }), // no date
      t({ id: '5', scheduledDate: TODAY, scheduledTime: '25:00' }), // invalid
      t({ id: '6', dueDate: TODAY, dueTime: '10:00' }), // deadline only
    ], TODAY);
    expect(out).toEqual([{ id: '1', title: 'x', emoji: '📞', startMin: 570, completed: true }]);
  });

  it('keeps a rolled-over time only in keep_time mode', () => {
    const rolled = [t({ scheduledDate: TODAY, scheduledTime: '08:00', rolledOver: true })];
    expect(selectTimedDayTasksOn(rolled, TODAY)).toEqual([]);
    expect(selectTimedDayTasksOn(rolled, TODAY, 'unschedule')).toEqual([]);
    expect(selectTimedDayTasksOn(rolled, TODAY, 'keep_time').map((x) => x.startMin)).toEqual([480]);
  });
});

describe('timed task clashes', () => {
  it('marks only later exclusive tasks and keeps stored times, including point tasks', () => {
    const timed = selectTimedDayTasksOn([
      t({ id: 'later', scheduledDate: ISO, scheduledTime: '10:02', durationMin: 3 }),
      t({ id: 'shared', scheduledDate: ISO, scheduledTime: '10:03', durationMin: 2, allowOverlap: true }),
      t({ id: 'point', scheduledDate: ISO, scheduledTime: '10:00' }),
      t({ id: 'next', scheduledDate: ISO, scheduledTime: '10:05' }),
      t({ id: 'locked', scheduledDate: ISO, scheduledTime: '12:05', allowOverlap: true }),
    ], ISO);
    const { placedBlocks, unplacedBlocks } = buildDayTimelineModel({
      prayers, plan, profile, todayIso: ISO, weekday: 2, habits: [], dayTasks: timed,
    });
    const find = (id: string) => placedBlocks.find((p) => p.dayTaskId === id);
    expect(find('point')).toMatchObject({ startMin: 600, durationMin: 0 });
    expect(find('point')).not.toHaveProperty('taskClash');
    expect(find('later')).toMatchObject({ startMin: 602, taskClash: true });
    expect(find('shared')).toMatchObject({ startMin: 603, allowOverlap: true });
    expect(find('shared')).not.toHaveProperty('taskClash');
    expect(find('next')).not.toHaveProperty('taskClash');
    expect(find('locked')).toBeUndefined();
    expect(unplacedBlocks).toContainEqual(expect.objectContaining({ dayTaskId: 'locked', conflictKind: 'prayer' }));
  });
});

describe('selectUntimedDayTasksOn', () => {
  const tasks = [
    t({ id: 'untimed', scheduledDate: TODAY }),
    t({ id: 'rolled', scheduledDate: TODAY, scheduledTime: '08:00', rolledOver: true }),
    t({ id: 'timed', scheduledDate: TODAY, scheduledTime: '09:00' }),
    t({ id: 'done', scheduledDate: TODAY, completed: true }),
    t({ id: 'other', scheduledDate: '2026-01-02' }),
  ];

  it('lists untimed and rolled-over tasks, with the old time as a hint', () => {
    expect(selectUntimedDayTasksOn(tasks, TODAY).map((x) => [x.id, x.requestedStartMin])).toEqual([['untimed', null], ['rolled', 480]]);
  });

  it('keep_time leaves the rolled-over timed task on the timeline instead', () => {
    expect(selectUntimedDayTasksOn(tasks, TODAY, 'keep_time').map((x) => x.id)).toEqual(['untimed']);
  });
});

describe('ringableDayTasks', () => {
  const maghrib: LockedInterval[] = [{ kind: 'prayer', startMin: 1020, endMin: 1050, reasonAr: 'المغرب' }];
  const at = (id: string, startMin: number, durationMin?: number) => ({ id, title: id, startMin, durationMin, completed: false });

  it('drops point and ranged tasks that touch a locked window', () => {
    const out = ringableDayTasks([at('before', 1015), at('start', 1020), at('overlap', 1000, 30), at('touching', 990, 30), at('after', 1050)], maghrib);
    expect(out.map((x) => x.id)).toEqual(['before', 'touching', 'after']);
  });
});

describe('schedule patches', () => {
  it('move saves date + time, and a duration only for sized tasks', () => {
    expect(dayTaskMovePatch('2026-01-02', undefined, 5, '11:00')).toStrictEqual({ scheduledDate: '2026-01-02', scheduledTime: '11:00', rolledOver: undefined });
    expect(dayTaskMovePatch(TODAY, 30, 45, '11:00')).toMatchObject({ scheduledDate: TODAY, durationMin: 45 });
  });

  it('auto-place, postpone and unplace all clear rolledOver', () => {
    expect(dayTaskAutoPlacePatch(TODAY, '11:00')).toStrictEqual({ scheduledDate: TODAY, scheduledTime: '11:00', rolledOver: undefined });
    expect(dayTaskPostponePatch('2026-01-05')).toStrictEqual({ scheduledDate: '2026-01-05', scheduledTime: undefined, rolledOver: undefined });
    expect(dayTaskUnplacePatch()).toStrictEqual({ scheduledTime: undefined, rolledOver: undefined });
  });
});

describe('anchorHit / nudgeAfterAnchor', () => {
  const prayer = { kind: 'prayer', startMin: 600, endMin: 607 };
  it('anchorHit: start inclusive, end exclusive', () => {
    expect(anchorHit(600, [prayer])).toBe(prayer);
    expect(anchorHit(607, [prayer])).toBeNull();
    expect(anchorHit(599, [prayer])).toBeNull();
  });

  it('returns the minute unchanged when free', () => {
    expect(nudgeAfterAnchor(500, [prayer])).toBe(500);
  });

  it('snaps to the next 5-min step after the anchor', () => {
    expect(nudgeAfterAnchor(601, [prayer])).toBe(610);
    expect(nudgeAfterAnchor(601, [{ kind: 'prayer', startMin: 600, endMin: 603 }])).toBe(605);
    expect(nudgeAfterAnchor(601, [prayer], 15)).toBe(615);
    expect(nudgeAfterAnchor(601, [{ kind: 'prayer', startMin: 600, endMin: 615 }])).toBe(615);
  });

  it('chains Isha flowing straight into the next anchor', () => {
    const isha = { kind: 'prayer', startMin: 1100, endMin: 1130 };
    const sleep = { kind: 'sleep', startMin: 1130, endMin: 1200 };
    expect(nudgeAfterAnchor(1110, [isha, sleep])).toBe(1200);
  });

  it('returns null when nudging crosses midnight', () => {
    const isha = { kind: 'prayer', startMin: 1100, endMin: 1130 };
    const sleep = { kind: 'sleep', startMin: 1130, endMin: 1440 };
    expect(nudgeAfterAnchor(1110, [isha, sleep])).toBeNull();
    expect(nudgeAfterAnchor(1400, [{ kind: 'sleep', startMin: 1380, endMin: 1440 }])).toBeNull();
  });

  it('morning sleep nudges to wake', () => {
    expect(nudgeAfterAnchor(100, [{ kind: 'sleep', startMin: 0, endMin: 360 }])).toBe(360);
  });
});

describe('nextDayTaskCompleted (toggle reads the store, not the timeline item)', () => {
  it('flips the STORE value even when the timeline item says otherwise', () => {
    const store = [{ id: 'a', completed: true }];
    const staleItem = { dayTaskId: 'a', completed: false }; // filtered/stale projection
    expect(staleItem.completed).toBe(false);
    expect(nextDayTaskCompleted(store, staleItem.dayTaskId)).toBe(false); // reopen
    expect(nextDayTaskCompleted([{ id: 'a', completed: false }], 'a')).toBe(true);
  });

  it('unknown/deleted task → null (no write)', () => {
    expect(nextDayTaskCompleted([], 'zzz')).toBeNull();
  });
});

describe('parseDayTaskAlarmId', () => {
  it('extracts ids that contain underscores', () => {
    expect(parseDayTaskAlarmId('daytask_2026-01-01_t_abc12_600')).toBe('t_abc12');
  });
  it('rejects other alarm ids', () => {
    expect(parseDayTaskAlarmId('task_2026-01-01_g1_600')).toBeNull();
    expect(parseDayTaskAlarmId(undefined)).toBeNull();
  });
});

describe('prayer-relative DayTasks & cascade patch', () => {
  it('resolves prayerAnchor live against prayers without mutating prayer timings', () => {
    const snap = JSON.stringify(prayers);
    const anchored = [
      t({ id: 'p1', scheduledDate: ISO, prayerAnchor: { ref: 'fajr', edge: 'after', offsetMin: 20 } }),
      t({ id: 'p2', scheduledDate: ISO, prayerAnchor: { ref: 'maghrib', edge: 'before', offsetMin: 15 } }),
    ];
    const timed = selectTimedDayTasksOn(anchored, ISO, 'tray', { prayers, profile, weekday: 2 });
    expect(timed.map((x) => [x.id, x.startMin])).toEqual([['p1', 330], ['p2', 1065]]);
    expect(selectUntimedDayTasksOn(anchored, ISO, 'tray', { prayers, profile, weekday: 2 })).toEqual([]);
    expect(JSON.stringify(prayers)).toBe(snap);
  });

  it('builds cascade shift/restore and tray patches cleanly', () => {
    expect(dayTaskCascadePatch(TODAY, 615)).toStrictEqual({ scheduledDate: TODAY, scheduledTime: '10:15', rolledOver: undefined });
    expect(dayTaskCascadePatch(TODAY, null)).toStrictEqual({ scheduledDate: TODAY, scheduledTime: undefined, rolledOver: undefined });
  });
});
