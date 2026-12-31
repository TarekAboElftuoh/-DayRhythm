/** Bedtime past midnight still leaves free time, and a prayer-linked task obeys the grid. */
import { describe, expect, it } from 'vitest';
import { dayTaskAutoPlacePatch, dayTaskPostponePatch, dayTaskUnplacePatch, selectTimedDayTasksOn } from '../../rhythm/dayTaskTimeline';
import { gridTaskPatch } from '../../rhythm/deferToday';
import { computeFreeWindows } from '../../rhythm/freeWindows';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { useTimelineMoves } from '../../../components/dashboard/useTimelineMoves';
import { spawnNextInstance } from '../../../components/dashboard/dayTaskRecurrence';
import type { DayTask } from '../../../types/dayrhythm';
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

describe('deep work before a bed after midnight', () => {
  it('still finds a place in the day', () => {
    const seasonalSleep = { ...d.plan.seasonalSleep!, windDownStartMin: 55 };
    const plan = { ...d.plan, bedtimeMin: 90, bedtimeAbsMin: 1530, seasonalSleep };
    const [study] = buildDayTimelineModel({
      prayers: d.prayers, plan, profile: d.profile, todayIso: ISO, nowMin: 600, untimedDayTasks: [{ id: 's', title: 'مذاكرة', durationMin: 60, requestedStartMin: null }],
    }).unplacedBlocks;
    expect(study.suggestedSlot?.startMin).toBeGreaterThanOrEqual(600);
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

  it('a repeating one gets its link back in the next round, however often today was changed', () => {
    const daily = { ...linked, recurrence: { freq: 'daily' as const, interval: 1 } };
    const place = (time24: string) => dayTaskAutoPlacePatch(ISO, time24);
    for (const steps of [[place('16:00')], [place('16:00'), place('17:00')], [dayTaskUnplacePatch(), place('16:00')], [place('16:00'), dayTaskUnplacePatch(), place('18:00')]]) {
      const today = steps.reduce<DayTask>((t, changes) => ({ ...t, ...gridTaskPatch(t, changes) }), daily);
      const done = { ...today, completed: true };
      const next = spawnNextInstance(done, [done], ISO, 5);
      expect([next?.prayerAnchor, next?.scheduledTime], JSON.stringify(steps)).toEqual([linked.prayerAnchor, undefined]);
    }
  });

  it('undoing a drag gives a one-off task its prayer back', () => {
    const free: DayTask = { ...linked, prayerAnchor: { ref: 'asr', edge: 'after', offsetMin: 30 } };
    const [placed] = buildDayTimelineModel({
      prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: ISO, dayTasks: selectTimedDayTasksOn([free], ISO, 'tray', ctx),
    }).placedBlocks;
    let live = free;
    const moves = useTimelineMoves({
      targetDate: ISO, calendarConnected: false, setIsSyncingAutoPlace: () => {}, setAutoPlacedBlockStarts: () => {}, setUnplacedLocalBlockIds: () => {},
      onExecuteCalendarActions: async () => ({ googleSynced: false, results: [] }), getDayTaskDurationMin: () => live.durationMin,
      onPatchDayTask: (_id, changes) => { live = { ...live, ...gridTaskPatch(live, changes) }; },
    });
    const commit = (startMin: number, time24: string, back = false) => moves.handleCommitTimelineItemMove(
      { kind: 'task', title: 'a', durationMin: 20, dayTaskId: 'a', ...(back && { prayerAnchor: placed.prayerAnchor }) }, { startMin, time24 });
    void commit(1000, '16:40');
    expect(live).toMatchObject({ prayerAnchor: null, scheduledTime: '16:40' });
    void commit(placed.startMin, '12:51', true);
    expect(selectTimedDayTasksOn([live], ISO, 'tray', ctx)[0]).toMatchObject({ startMin: placed.startMin, prayerAnchor: free.prayerAnchor });
  });

  it('keeps its link on another day, and a repeating one remembers it', () => {
    expect(gridTaskPatch(linked, dayTaskPostponePatch('2026-03-11'))).not.toHaveProperty('prayerAnchor');
    const series = { ...linked, recurrence: { freq: 'daily' as const, interval: 1 } };
    expect(gridTaskPatch(series, dayTaskAutoPlacePatch(ISO, '16:00')).deferredFrom?.prayerAnchor).toEqual(linked.prayerAnchor);
  });
});
