/** Owner decision: until wake-up, a repeating task ticked after midnight counts for yesterday and leaves today's in place. */
import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../../types/dayrhythm';
import { applyRollover, insertTask, stampTask } from '../../../components/dashboard/dayTaskModel';
import { completedOnIso, completeRepeating } from '../../../components/dashboard/taskCompletionDay';
import { withdrawNextInstance } from '../../../components/dashboard/dayTaskRecurrence';
import { selectView } from '../../../components/tasks/taskViews';
import { setActiveTimeZone } from '../../prayer/activeTimeZone';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { task } from '../simulation/fixtures.test-helpers';

const TZ = 'Africa/Cairo';
const [YESTERDAY, TODAY, NEXT] = ['2026-03-24', '2026-03-25', '2026-03-26']; // Tuesday, Wednesday, Thursday
const WAKE = 300;
const daily = (patch: Partial<DayTask> = {}) => task('d', { scheduledDate: YESTERDAY, scheduledTime: '21:00', recurrence: { freq: 'daily', interval: 1 }, ...patch });

/** Rolls the row over at midnight, then ticks it at `nowMin` today. */
function tick(row: DayTask, nowMin: number) {
  const [open] = applyRollover([row], TODAY);
  const now = zonedMinuteToEpochMs(TODAY, nowMin, TZ);
  const { done, next } = completeRepeating(stampTask(open, { ...open, completed: true }, now), [open], { todayIso: TODAY, nowMin, wakeMin: WAKE }, now);
  return { done, next, now, all: next ? insertTask([done], next) : [done] };
}

describe('ticked after midnight', () => {
  it('counts for yesterday before wake-up, for today from wake-up on', () => {
    for (const nowMin of [1, 30, WAKE - 1]) {
      const { done, next } = tick(daily(), nowMin);
      expect([done.scheduledDate, next?.scheduledDate, next?.scheduledTime], String(nowMin)).toEqual([YESTERDAY, TODAY, '21:00']);
    }
    for (const nowMin of [WAKE, 600]) {
      const { done, next } = tick(daily(), nowMin);
      expect([done.scheduledDate, next?.scheduledDate], String(nowMin)).toEqual([TODAY, NEXT]);
    }
  });

  it('holds for a deadline, for "after completion" and for a weekly rule', () => {
    expect(tick(daily({ dueDate: YESTERDAY }), 30).next).toMatchObject({ scheduledDate: TODAY, dueDate: TODAY });
    expect(tick(daily({ recurrence: { freq: 'daily', interval: 1, basis: 'completion' } }), 30).next?.scheduledDate).toBe(TODAY);
    expect(tick(daily({ recurrence: { freq: 'weekly', interval: 1, byWeekday: [2, 3] } }), 30).next?.scheduledDate).toBe(TODAY);
  });

  it("today's own instance, ticked early, is not handed out a second time", () => {
    for (const basis of ['schedule', 'completion'] as const) {
      const { done, next } = tick(daily({ scheduledDate: TODAY, recurrence: { freq: 'daily', interval: 1, basis } }), 30);
      expect([done.scheduledDate, next?.scheduledDate], basis).toEqual([TODAY, NEXT]);
    }
  });

  it('is summed with yesterday, keeps its real minute, and a one-off task is untouched', () => {
    setActiveTimeZone(TZ);
    const { done, now } = tick(daily(), 30);
    expect([done.completedAt, completedOnIso(done, TZ)]).toEqual([now, YESTERDAY]);
    expect(selectView([done], 'today', TODAY, now)).toEqual([]);
    const once = tick(daily({ recurrence: undefined }), 30);
    expect([once.done.scheduledDate, once.next, completedOnIso(once.done, TZ)]).toEqual([TODAY, null, TODAY]);
  });

  it('unticking gives back one open instance on its own plan', () => {
    const { done, all, now } = tick(daily({ recurrence: { freq: 'weekly', interval: 1, byWeekday: [0] }, scheduledDate: '2026-03-22' }), 30);
    const reopened = stampTask(done, { ...done, completed: false }, now + 1);
    const after = applyRollover(insertTask(insertTask(all, reopened), withdrawNextInstance(done, all, now + 1)!), TODAY);
    const open = after.filter((t) => !t.deleted && !t.completed);
    expect(open).toMatchObject([{ id: 'd', scheduledDate: TODAY, seriesPhase: { date: '2026-03-22', movedTo: TODAY } }]);
  });
});
