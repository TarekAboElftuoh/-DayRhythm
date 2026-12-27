import { describe, expect, it } from 'vitest';
import type { DayTask, TaskRecurrence } from '../../types/rhythm/dayTask';
import { addDaysIso, nextInstanceId, nextOccurrenceIso, spawnNextInstance } from './dayTaskRecurrence';

const mkTask = (overrides: Partial<DayTask> = {}): DayTask => ({
  id: 't_root',
  title: 'مراجعة',
  completed: true,
  listId: 'عام',
  priority: 'medium',
  subtasks: [
    { id: 's1', title: 'خطوة 1', done: true, completedAt: 4000 },
    { id: 's2', title: 'خطوة 2', done: true, completedAt: 4500 },
  ],
  createdAt: 1000,
  updatedAtMs: 2000,
  scheduledDate: '2026-12-07',
  dueDate: '2026-12-07',
  ...overrides,
});

describe('nextInstanceId', () => {
  it('produces deterministic date-independent ids across devices', () => {
    const root = mkTask({ id: 't_abc' });
    const second = mkTask({ id: 't_abc~1', seriesId: 't_abc', seq: 1 });
    // Two offline devices completing the same task on different dates get identical IDs for LWW dedup.
    expect(nextInstanceId(root)).toBe('t_abc~1');
    expect(nextInstanceId(second)).toBe('t_abc~2');
  });
});

describe('nextOccurrenceIso', () => {
  it('handles daily schedule & overdue skip-forward', () => {
    const rec: TaskRecurrence = { freq: 'daily', interval: 1 };
    expect(nextOccurrenceIso(rec, '2026-12-07', '2026-12-07')).toBe('2026-12-08');
    // Overdue daily task completed today -> tomorrow, never today or past.
    expect(nextOccurrenceIso(rec, '2026-12-01', '2026-12-07')).toBe('2026-12-08');
    // Multi-day interval keeps schedule cadence past completedIso.
    expect(nextOccurrenceIso({ freq: 'daily', interval: 3 }, '2026-12-01', '2026-12-05')).toBe('2026-12-07');
  });

  it('handles weekly multi-day, interval > 1, and absent byWeekday', () => {
    // 2026-12-07 is Monday (1). byWeekday = [1, 3] (Mon, Wed)
    const multi: TaskRecurrence = { freq: 'weekly', interval: 1, byWeekday: [1, 3] };
    expect(nextOccurrenceIso(multi, '2026-12-07', '2026-12-07')).toBe('2026-12-09'); // Wed same week
    expect(nextOccurrenceIso(multi, '2026-12-09', '2026-12-09')).toBe('2026-12-14'); // Mon next week

    // interval > 1 jumps `interval` weeks after base week's last weekday
    const biweekly: TaskRecurrence = { freq: 'weekly', interval: 2, byWeekday: [1, 3] };
    expect(nextOccurrenceIso(biweekly, '2026-12-07', '2026-12-07')).toBe('2026-12-09'); // still in base week
    expect(nextOccurrenceIso(biweekly, '2026-12-09', '2026-12-09')).toBe('2026-12-21'); // 2 weeks after Mon Dec 7

    // Absent byWeekday falls back to baseIso weekday
    expect(nextOccurrenceIso({ freq: 'weekly', interval: 2 }, '2026-12-09', '2026-12-09')).toBe('2026-12-23');
  });

  it('clamps monthly 31st -> 28th -> 31st without drift', () => {
    const rec: TaskRecurrence = { freq: 'monthly', interval: 1, byMonthDay: 31 };
    expect(nextOccurrenceIso(rec, '2026-01-31', '2026-01-31')).toBe('2026-02-28');
    expect(nextOccurrenceIso(rec, '2026-02-28', '2026-02-28')).toBe('2026-03-31');
    expect(nextOccurrenceIso(rec, '2026-03-31', '2026-03-31')).toBe('2026-04-30');
    // Leap year Feb
    expect(nextOccurrenceIso(rec, '2024-01-31', '2024-01-31')).toBe('2024-02-29');
  });

  it('supports completion basis and until cutoff', () => {
    const rec: TaskRecurrence = { freq: 'daily', interval: 4, basis: 'completion', until: '2026-12-15' };
    expect(nextOccurrenceIso(rec, '2026-12-01', '2026-12-10')).toBe('2026-12-14');
    expect(nextOccurrenceIso(rec, '2026-12-01', '2026-12-12')).toBeNull(); // 12+4 = 16 > 15
  });
});

describe('spawnNextInstance', () => {
  it('clones fields, resets subtasks/completion/rollover, and links series', () => {
    const done = mkTask({
      emoji: '📌',
      priority: 'high',
      durationMin: 30,
      scheduledTime: '09:00',
      notes: 'تفاصيل',
      rolledOver: true,
      completedAt: 5000,
      recurrence: { freq: 'daily', interval: 1 },
    });
    const next = spawnNextInstance(done, [done], '2026-12-07', 9000);
    expect(next).toEqual({
      id: 't_root~1',
      title: 'مراجعة',
      emoji: '📌',
      completed: false,
      listId: 'عام',
      priority: 'high',
      durationMin: 30,
      scheduledTime: '09:00',
      notes: 'تفاصيل',
      subtasks: [
        { id: 's1', title: 'خطوة 1', done: false },
        { id: 's2', title: 'خطوة 2', done: false },
      ],
      recurrence: { freq: 'daily', interval: 1 },
      seriesId: 't_root',
      seq: 1,
      scheduledDate: '2026-12-08',
      dueDate: '2026-12-08',
      createdAt: 9000,
      updatedAtMs: 9000,
    });
  });

  it('prevents resurrection when tombstone exists and is no-op on reopen+recomplete', () => {
    const done = mkTask({ recurrence: { freq: 'daily', interval: 1 } });
    const tombstone = mkTask({ id: 't_root~1', seriesId: 't_root', seq: 1, deleted: true });
    expect(spawnNextInstance(done, [done, tombstone], '2026-12-07', 9000)).toBeNull();

    // Live next instance also prevents duplicate spawn on reopen + recomplete.
    const liveNext = mkTask({ id: 't_root~1', seriesId: 't_root', seq: 1, completed: false });
    expect(spawnNextInstance(done, [done, liveNext], '2026-12-07', 9000)).toBeNull();

    // Edge case (documented): once a tombstone is purged after TTL, `all` no longer contains
    // `t_root~1`, so re-completing `t_root` after tombstone purge would spawn `t_root~1` again.
    expect(spawnNextInstance(done, [done], '2026-12-07', 9000)?.id).toBe('t_root~1');
  });

  it('strips subtask completedAt on spawn and skips spawn when higher seq exists in series', () => {
    const done = mkTask({ recurrence: { freq: 'daily', interval: 1 } });
    const spawned = spawnNextInstance(done, [done], '2026-12-07', 9000);
    expect(spawned?.subtasks).toEqual([
      { id: 's1', title: 'خطوة 1', done: false },
      { id: 's2', title: 'خطوة 2', done: false },
    ]);
    expect(spawned?.subtasks[0]).not.toHaveProperty('completedAt');

    const laterInSeries = mkTask({ id: 't_root~2', seriesId: 't_root', seq: 2, completed: false });
    expect(spawnNextInstance(done, [done, laterInSeries], '2026-12-07', 9000)).toBeNull();

    const otherSeries = mkTask({ id: 't_other~5', seriesId: 't_other', seq: 5, completed: false });
    expect(spawnNextInstance(done, [done, otherSeries], '2026-12-07', 9000)?.id).toBe('t_root~1');
    expect(addDaysIso('2026-01-31', 1)).toBe('2026-02-01');
  });

  it('preserves prayerAnchor on spawned next recurring occurrence', () => {
    const anchor = { ref: 'fajr' as const, edge: 'after' as const, offsetMin: 20 };
    const done = mkTask({ recurrence: { freq: 'daily', interval: 1 }, prayerAnchor: anchor });
    const spawned = spawnNextInstance(done, [done], '2026-12-07', 9000);
    expect(spawned?.prayerAnchor).toEqual(anchor);
    expect(spawned?.prayerAnchor).not.toBe(anchor);
  });
});
