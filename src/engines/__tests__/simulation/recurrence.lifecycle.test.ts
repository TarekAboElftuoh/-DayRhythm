/** Multi-day repeating task lifecycles: complete, roll over, reopen. */
import { describe, expect, it } from 'vitest';
import { applyRollover } from '../../../components/dashboard/dayTaskModel';
import { spawnNextInstance } from '../../../components/dashboard/dayTaskRecurrence';
import type { DayTask } from '../../../types/dayrhythm';
import { task } from './fixtures.test-helpers';

const complete = (t: DayTask, onIso: string): DayTask =>
  spawnNextInstance({ ...t, completed: true }, [{ ...t, completed: true }], onIso, 1000)!;

describe('repeating task lifecycle', () => {
  it('keeps the deadline time and the overlap choice on the next instance', () => {
    const next = complete(task('a', {
      recurrence: { freq: 'daily', interval: 1 },
      scheduledDate: '2026-03-02', dueDate: '2026-03-02', dueTime: '17:30', allowOverlap: true,
    }), '2026-03-02');
    expect(next).toMatchObject({ dueDate: '2026-03-03', dueTime: '17:30', allowOverlap: true });
  });

  it('keeps a month-end series on the month end without a stored rule day', () => {
    let t = task('m', { recurrence: { freq: 'monthly', interval: 1 }, dueDate: '2027-01-31', scheduledDate: '2027-01-31' });
    const dates: string[] = [];
    for (let i = 0; i < 4; i++) {
      t = complete(t, t.dueDate!);
      dates.push(t.dueDate!);
    }
    expect(dates).toEqual(['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31']);
  });

  it('a weekly series done late stays on its weekday', () => {
    const monday = task('w', { recurrence: { freq: 'weekly', interval: 1 }, scheduledDate: '2026-03-02' });
    const [rolled] = applyRollover(applyRollover([monday], '2026-03-03'), '2026-03-04');
    expect(rolled.scheduledDate).toBe('2026-03-04');
    expect(complete(rolled, '2026-03-04').scheduledDate).toBe('2026-03-09');
  });

  it('a monthly series rolled into the next month does not skip it', () => {
    const t = task('r', { recurrence: { freq: 'monthly', interval: 1, byMonthDay: 25 }, scheduledDate: '2026-03-25' });
    const [rolled] = applyRollover([t], '2026-04-02');
    expect(complete(rolled, '2026-04-02').scheduledDate).toBe('2026-04-25');
  });

  it('a monthly series dated before its rule day runs on that day this month', () => {
    for (const interval of [1, 3]) {
      const t = task('d', { recurrence: { freq: 'monthly', interval, byMonthDay: 25 }, scheduledDate: '2026-03-10', dueDate: '2026-03-10' });
      expect(complete(t, '2026-03-10').dueDate).toBe('2026-03-25');
    }
  });

  it('a monthly series done late stays on its day of month', () => {
    const t = task('mm', { recurrence: { freq: 'monthly', interval: 1 }, scheduledDate: '2026-03-05' });
    const [rolled] = applyRollover([t], '2026-03-08');
    expect(complete(rolled, '2026-03-08').scheduledDate).toBe('2026-04-05');
  });
});
