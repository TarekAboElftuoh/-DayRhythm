import { describe, it, expect } from 'vitest';
import {
  anchorHit, nextDayTaskCompleted, nudgeAfterAnchor, parseDayTaskAlarmId, selectTimedDayTasksToday,
} from './dayTaskTimeline';

const TODAY = '2026-01-01';
const t = (over: Record<string, unknown>) => ({ id: 'a', title: 'x', completed: false, ...over }) as Parameters<typeof selectTimedDayTasksToday>[0][number];

describe('selectTimedDayTasksToday', () => {
  it('keeps only today + valid dueTime, preserves completed/emoji', () => {
    const out = selectTimedDayTasksToday([
      t({ id: '1', dueDate: TODAY, dueTime: '09:30', emoji: '📞', completed: true }),
      t({ id: '2', dueDate: TODAY }), // no time
      t({ id: '3', dueDate: '2026-01-02', dueTime: '10:00' }), // other day
      t({ id: '4', dueTime: '10:00' }), // no date
      t({ id: '5', dueDate: TODAY, dueTime: '25:00' }), // invalid
      t({ id: '6', dueDate: TODAY, dueTime: 'abc' }),
    ], TODAY);
    expect(out).toEqual([{ id: '1', title: 'x', emoji: '📞', startMin: 570, completed: true }]);
  });

  it('skips rolled-over tasks even with a stale dueTime', () => {
    expect(selectTimedDayTasksToday([t({ dueDate: TODAY, dueTime: '08:00', rolledOver: true })], TODAY)).toEqual([]);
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
