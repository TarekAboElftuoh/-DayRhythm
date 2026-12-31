/** Bedtime past midnight still leaves free time, and a prayer-linked task obeys the grid. */
import { describe, expect, it } from 'vitest';
import { dayTaskAutoPlacePatch, dayTaskPostponePatch, dayTaskUnplacePatch, selectTimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { gridTaskPatch } from '../../rhythm/deferToday';
import { computeFreeWindows } from '../../rhythm/freeWindows';
import { dayOf, task } from '../simulation/fixtures.test-helpers';

const ISO = '2026-03-10';
const d = dayOf(ISO);

describe('late bedtime', () => {
  it('keeps the evening free when bed is after midnight but later on the clock than the wake', () => {
    const plan = { ...d.plan, bedtimeMin: d.plan.dayStartMin + 1, bedtimeAbsMin: 1440 + d.plan.dayStartMin + 1 };
    const free = computeFreeWindows({ prayers: d.prayers, plan, profile: d.profile, todayIso: ISO });
    expect(free.at(-1)?.endMin).toBe(1440);
    expect(free.reduce((sum, w) => sum + w.durationMin, 0)).toBeGreaterThan(300);
  });
});

describe('prayer-linked task', () => {
  const ctx = { prayers: d.prayers, profile: d.profile, weekday: d.weekday };
  const linked = task('a', { scheduledDate: ISO, prayerAnchor: { ref: 'dhuhr', edge: 'after', offsetMin: 45 }, durationMin: 20 });
  const startAfter = (changes: Parameters<typeof gridTaskPatch>[1], date = ISO) =>
    selectTimedDayTasksOn([{ ...linked, ...gridTaskPatch(linked, changes) }], date, 'tray', ctx)[0]?.startMin;

  it('takes the time it was given, and really goes to the tray', () => {
    expect(startAfter(dayTaskAutoPlacePatch(ISO, '16:00'))).toBe(960);
    expect(startAfter(dayTaskUnplacePatch())).toBeUndefined();
  });

  it('keeps its link on another day, and a repeating one remembers it', () => {
    expect(gridTaskPatch(linked, dayTaskPostponePatch('2026-03-11'))).not.toHaveProperty('prayerAnchor');
    const series = { ...linked, recurrence: { freq: 'daily' as const, interval: 1 } };
    expect(gridTaskPatch(series, dayTaskAutoPlacePatch(ISO, '16:00')).deferredFrom?.prayerAnchor).toEqual(linked.prayerAnchor);
  });
});
