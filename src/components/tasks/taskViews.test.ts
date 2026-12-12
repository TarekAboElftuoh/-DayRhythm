import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { DONE_TTL_MS } from '../dashboard/dayTaskPurge';
import { createdAtMs, formatStampAr, selectView, sortView, taskTabCue } from './taskViews';
import { countOpenTasks } from '../dashboard/dayTaskModel';
import { ARCHIVE_LIST } from '../rituals/ritualWindow';

const mk = (id: string, extra: Partial<DayTask> = {}): DayTask => ({
  id, title: id, completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1000, updatedAtMs: 1000, ...extra,
});

describe('selectView', () => {
  const todayIso = '2026-01-28';
  const todayNoon = new Date(2026, 0, 28, 12, 0).getTime();
  const yesterdayNoon = new Date(2026, 0, 27, 12, 0).getTime();

  it('today: includes overdue + today open and sinks tasks completed today to bottom', () => {
    const tasks = [
      mk('doneToday', { scheduledDate: '2026-01-28', completed: true, completedAt: todayNoon }),
      mk('doneOld', { scheduledDate: '2026-01-27', completed: true, completedAt: yesterdayNoon }),
      mk('overdue', { scheduledDate: '2026-01-26' }),
      mk('todayOpen', { scheduledDate: '2026-01-28', scheduledTime: '09:00' }),
      mk('tomorrow', { scheduledDate: '2026-01-29' }),
      mk('deleted', { scheduledDate: '2026-01-28', deleted: true }),
    ];
    expect(selectView(tasks, 'today', todayIso, todayNoon).map((t) => t.id))
      .toEqual(['overdue', 'todayOpen', 'doneToday']);
  });

  it('upcoming: includes +1..+7 across month rollover, nearest first, excludes today/+8/completed', () => {
    const tasks = [
      mk('today', { scheduledDate: '2026-01-28' }),
      mk('plus7', { scheduledDate: '2026-02-04' }),
      mk('plus1', { scheduledDate: '2026-01-29' }),
      mk('plus8', { scheduledDate: '2026-02-05' }),
      mk('plus2Done', { scheduledDate: '2026-01-30', completed: true, completedAt: todayNoon }),
      mk('plus3', { scheduledDate: '2026-01-31' }),
    ];
    expect(selectView(tasks, 'upcoming', todayIso, todayNoon).map((t) => t.id))
      .toEqual(['plus1', 'plus3', 'plus7']);
  });

  it('all: returns all open tasks nearest first with undated last', () => {
    const tasks = [
      mk('undated', {}),
      mk('later', { scheduledDate: '2026-02-10' }),
      mk('soon', { scheduledDate: '2026-01-28' }),
      mk('done', { scheduledDate: '2026-01-28', completed: true, completedAt: todayNoon }),
    ];
    expect(selectView(tasks, 'all', todayIso, todayNoon).map((t) => t.id))
      .toEqual(['soon', 'later', 'undated']);
  });

  it('done: returns non-expired completed tasks newest completedAt first, keeps legacy', () => {
    const now = DONE_TTL_MS + 50_000;
    const tasks = [
      mk('older', { completed: true, completedAt: now - 5000 }),
      mk('newest', { completed: true, completedAt: now - 100 }),
      mk('expired', { completed: true, completedAt: now - DONE_TTL_MS - 1 }),
      mk('legacy', { completed: true }),
      mk('open', { completed: false }),
    ];
    expect(selectView(tasks, 'done', todayIso, now).map((t) => t.id))
      .toEqual(['newest', 'older', 'legacy']);
  });
});

describe('sortView', () => {
  const tsNew = Date.UTC(2026, 6, 1);
  const tsOld = Date.UTC(2025, 6, 1);

  it('is a no-op for done view', () => {
    const done = [mk('a', { completed: true, completedAt: 100 }), mk('b', { completed: true, completedAt: 500 })];
    expect(sortView(done, 'priority', 'done')).toBe(done);
  });

  it('sorts by due (date asc, timed before untimed, priority, undated last)', () => {
    const list = [
      mk('undated', { priority: 'high' }),
      mk('untimedHigh', { scheduledDate: '2026-01-28', priority: 'high' }),
      mk('timedLate', { scheduledDate: '2026-01-28', scheduledTime: '15:00', priority: 'high' }),
      mk('timedEarly', { scheduledDate: '2026-01-28', scheduledTime: '08:00', priority: 'low' }),
      mk('untimedLow', { scheduledDate: '2026-01-28', priority: 'low' }),
      mk('nextDay', { scheduledDate: '2026-01-29', scheduledTime: '07:00', priority: 'high' }),
    ];
    expect(sortView(list, 'due', 'all').map((t) => t.id))
      .toEqual(['timedEarly', 'timedLate', 'untimedHigh', 'untimedLow', 'nextDay', 'undated']);
  });

  it('sorts by priority then due date, and by createdAtMs desc (using id fallback)', () => {
    const a = mk('a', { priority: 'low', scheduledDate: '2026-01-28', createdAt: tsOld });
    const b = mk(`t_${tsNew.toString(36)}abcd`, { priority: 'high', createdAt: 0 });
    const c = mk('c', { priority: 'high', scheduledDate: '2026-01-29', createdAt: 0 });
    expect(sortView([a, b, c], 'priority', 'all').map((t) => t.id)).toEqual([c.id, b.id, 'a']);
    expect(sortView([a, b, c], 'created', 'all').map((t) => t.id)).toEqual([b.id, 'a', 'c']);
  });

  it('keeps completed-today tasks sunk to the bottom in today view unless held', () => {
    const list = [
      mk('doneHigh', { completed: true, completedAt: 9999, priority: 'high', scheduledDate: '2026-01-28' }),
      mk('openLow', { priority: 'low', scheduledDate: '2026-01-28' }),
    ];
    expect(sortView(list, 'priority', 'today').map((t) => t.id)).toEqual(['openLow', 'doneHigh']);
    expect(sortView(list, 'priority', 'today', new Set(['doneHigh'])).map((t) => t.id)).toEqual(['doneHigh', 'openLow']);
  });

  it('keeps completed-but-held tasks visible in upcoming and all views until released', () => {
    const todayIso = '2026-01-28';
    const tasks = [
      mk('upDone', { scheduledDate: '2026-01-29', completed: true, completedAt: 5000 }),
      mk('allDone', { scheduledDate: '2026-02-15', completed: true, completedAt: 5000 }),
    ];
    expect(selectView(tasks, 'upcoming', todayIso, 5000).map((t) => t.id)).toEqual([]);
    expect(selectView(tasks, 'upcoming', todayIso, 5000, new Set(['upDone'])).map((t) => t.id)).toEqual(['upDone']);
    expect(selectView(tasks, 'all', todayIso, 5000).map((t) => t.id)).toEqual([]);
    expect(selectView(tasks, 'all', todayIso, 5000, new Set(['allDone'])).map((t) => t.id)).toEqual(['allDone']);
  });
});

describe('taskTabCue', () => {
  const todayIso = '2026-01-31';

  it('evaluates 4 cue states with first-match precedence across month rollover', () => {
    const tOverdue = mk('ov', { scheduledDate: '2026-01-29' });
    const tToday = mk('td', { scheduledDate: '2026-01-31' });
    const tTomorrow = mk('tm', { scheduledDate: '2026-02-01' });
    const tSoon = mk('sn', { scheduledDate: '2026-02-07' });
    const tFar = mk('fr', { scheduledDate: '2026-02-08' });
    const tDoneToday = mk('dn', { scheduledDate: '2026-01-31', completed: true });

    expect(taskTabCue([tOverdue, tToday, tTomorrow, tSoon], todayIso)).toEqual({ kind: 'count', count: 2 });
    expect(taskTabCue([tDoneToday, tTomorrow, tSoon], todayIso)).toEqual({ kind: 'tomorrow' });
    expect(taskTabCue([tDoneToday, tSoon, tFar], todayIso)).toEqual({ kind: 'soon' });
    expect(taskTabCue([tDoneToday, tFar, mk('un')], todayIso)).toEqual({ kind: 'none' });
  });
});

describe('createdAtMs & formatStampAr', () => {
  it('returns positive createdAt, decodes t_<base36> after 2020-01-01, else null', () => {
    const ms = Date.UTC(2026, 3, 15, 10, 30);
    expect(createdAtMs({ id: 'x', createdAt: 42 })).toBe(42);
    expect(createdAtMs({ id: `t_${ms.toString(36)}`, createdAt: 0 })).toBe(ms);
    expect(createdAtMs({ id: `t_${ms.toString(36)}z9k1`, createdAt: 0 })).toBe(ms);
    expect(createdAtMs({ id: `t_${Date.UTC(2020, 0, 1).toString(36)}`, createdAt: 0 })).toBeNull();
    expect(createdAtMs({ id: 't_1', createdAt: 0 })).toBeNull();
    expect(createdAtMs({ id: 't_ls_0', createdAt: 0 })).toBeNull();
  });

  it('formats 12-hour Arabic date and time stamps cleanly', () => {
    expect(formatStampAr(new Date(2026, 11, 11, 0, 5).getTime())).toBe('11 ديسمبر · 12:05 ص');
    expect(formatStampAr(new Date(2026, 0, 4, 15, 30).getTime())).toBe('4 يناير · 3:30 م');
    expect(formatStampAr(Number.NaN)).toBe('');
  });
});

describe('archived tasks', () => {
  it('stay out of the open-task badge count', () => {
    const live = mk('live', { scheduledDate: '2026-01-31' });
    const old = mk('old', { scheduledDate: '2026-01-31', listId: ARCHIVE_LIST });
    expect(taskTabCue([live, old], '2026-01-31')).toEqual({ kind: 'count', count: 1 });
    expect(taskTabCue([old], '2026-01-31')).toEqual({ kind: 'none' });
    expect(countOpenTasks([live, old])).toBe(1);
  });
});
