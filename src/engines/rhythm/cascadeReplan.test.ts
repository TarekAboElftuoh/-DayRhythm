import { describe, expect, it } from 'vitest';
import type { DayTask } from '../../types/rhythm/dayTask';
import { formatMinutes24h } from '../prayer/formatting';
import { CASCADE_SHIFT_MAX, CASCADE_SHIFT_MIN, CASCADE_SHIFT_STEP } from './cascadeShift';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from './timelineTypes';
import {
  applyCascadeTaskPatches,
  buildCascadeTaskPatches,
  buildCascadeUndoTaskPatches,
  isFlexibleCascadeItem,
  planCascadeReplan,
} from './cascadeReplan';

const TODAY = '2026-04-12';
const TOMORROW = '2026-04-13';

const taskItem = (id: string, startMin: number, durationMin = 30, extra: Partial<DayTimelinePlacedItem> = {}): DayTimelinePlacedItem => ({
  id: `placed_task_${id}`,
  kind: 'task',
  sourceId: id,
  dayTaskId: id,
  title: `مهمة ${id}`,
  emoji: '📝',
  startMin,
  endMin: startMin + durationMin,
  durationMin,
  completed: false,
  energyCategory: 'light',
  ...extra,
});

const eventItem = (id: string, startMin: number, durationMin: number, extra: Partial<DayTimelinePlacedItem> = {}): DayTimelinePlacedItem => ({
  id: `placed_blk_${id}`,
  kind: 'event',
  sourceId: id,
  scheduleBlockId: id,
  title: `حدث ${id}`,
  emoji: '📅',
  startMin,
  endMin: startMin + durationMin,
  durationMin,
  completed: false,
  energyCategory: 'light',
  ...extra,
});

const lockedBlock = (
  id: string,
  kind: DayTimelineLockedBlock['kind'],
  titleAr: string,
  startMin: number,
  endMin: number,
): DayTimelineLockedBlock => ({
  id, kind, titleAr, emoji: kind === 'prayer' ? '🕌' : '🛏️',
  startMin, endMin, durationMin: endMin - startMin, isLocked: true,
});

describe('planCascadeReplan — gap absorption', () => {
  it('absorbs the full +15m shift in a 15m free gap so later blocks stay anchored', () => {
    const placed = [taskItem('a', 600, 30), taskItem('b', 645, 30), taskItem('c', 675, 30)];
    const res = planCascadeReplan({ placedBlocks: placed, lockedBlocks: [], nowMin: 600, todayIso: TODAY });

    expect(res.moves.map((m) => [m.item.dayTaskId, m.prevStartMin, m.nextStartMin, m.deltaMin])).toEqual([
      ['a', 600, 615, 15],
    ]);
    expect(res.overflow).toHaveLength(0);
    expect(res.anchoredCount).toBe(2);
    expect(res.absorbedMin).toBe(15);
  });

  it('partially absorbs shift across small gaps before anchoring the rest', () => {
    // a: 10:00-10:30, 5m gap, b: 10:35-11:05, 10m gap, c: 11:15-11:45
    const placed = [taskItem('a', 600, 30), taskItem('b', 635, 30), taskItem('c', 675, 30)];
    const res = planCascadeReplan({ placedBlocks: placed, lockedBlocks: [], nowMin: 600, todayIso: TODAY });

    expect(res.moves.map((m) => [m.item.dayTaskId, m.nextStartMin, m.deltaMin])).toEqual([
      ['a', 615, 15],
      ['b', 645, 10],
    ]);
    expect(res.anchoredCount).toBe(1);
    expect(res.absorbedMin).toBe(15);
  });
});

describe('planCascadeReplan — prayer hopping, fixed blocks & sleep sanctuary', () => {
  it('hops over locked prayers without mutating them and guarantees zero overlaps', () => {
    const dhuhr = lockedBlock('locked_prayer_dhuhr', 'prayer', 'صلاة الظهر', 720, 740);
    const placed = [taskItem('a', 690, 30), taskItem('b', 745, 30), taskItem('c', 810, 30)];
    const beforeSnap = JSON.stringify({ placed, dhuhr });

    const res = planCascadeReplan({ placedBlocks: placed, lockedBlocks: [dhuhr], nowMin: 690, todayIso: TODAY });

    expect(JSON.stringify({ placed, dhuhr })).toBe(beforeSnap);
    expect(res.moves.map((m) => [m.item.dayTaskId, m.nextStartMin, m.hoppedLocked])).toEqual([
      ['a', 740, ['صلاة الظهر']],
      ['b', 770, []],
    ]);
    expect(res.anchoredCount).toBe(1); // c at 810 stays anchored (770+30=800 <= 810)
  });

  it('never shifts fixed events, completed items, or live magnet habits, and hops around them', () => {
    const fixedMeeting = eventItem('m1', 630, 30, {
      scheduleBlock: {
        id: 'm1', emojiPair: '🤝', categoryAr: 'اجتماع ثابت', startMin: 630, durationMin: 30,
        minDurationMin: 30, isAnchor: false, isHardBlock: true, travelGroup: 'A_FIXED',
        canShiftEvening: false, completed: false, deleted: false,
      },
    });
    const doneTask = taskItem('done', 660, 30, { completed: true });
    const placed = [taskItem('a', 600, 30), fixedMeeting, doneTask, taskItem('b', 690, 30)];

    expect(isFlexibleCascadeItem(fixedMeeting)).toBe(false);
    expect(isFlexibleCascadeItem(doneTask)).toBe(false);

    const res = planCascadeReplan({ placedBlocks: placed, lockedBlocks: [], nowMin: 600, todayIso: TODAY });
    expect(res.moves.map((m) => [m.item.dayTaskId, m.nextStartMin])).toEqual([
      ['a', 690],
      ['b', 720],
    ]);
  });

  it('routes overflow before sleep sanctuary to tray without losing items or entering sleep', () => {
    // Sleep 22:30 (1350) -> 05:00 (+390 = 1740)
    const sleep = lockedBlock('locked_seasonal_sleep', 'sleep', 'النوم الليلي الموسمي', 1350, 1740);
    const placed = [taskItem('a', 1305, 30), taskItem('b', 1335, 15)];
    const res = planCascadeReplan({
      placedBlocks: placed, lockedBlocks: [sleep], nowMin: 1305, bedtimeMin: 1350, wakeMin: 300, todayIso: TODAY,
    });

    expect(res.moves.map((m) => [m.item.dayTaskId, m.nextStartMin])).toEqual([['a', 1320]]);
    expect(res.overflow.map((o) => [o.item.dayTaskId, o.destination])).toEqual([['b', 'tray']]);
    expect(res.moves.every((m) => m.nextStartMin + m.durationMin <= 1350)).toBe(true);
  });
});

describe('planCascadeReplan — single-step undo snapshot', () => {
  it('restores exact pre-cascade state for moved and overflowed tasks in one undo', () => {
    const sleep = lockedBlock('locked_seasonal_sleep', 'sleep', 'النوم الليلي الموسمي', 1350, 1740);
    const placed = [taskItem('a', 1305, 30), taskItem('b', 1335, 15)];
    const tasks: DayTask[] = [
      { id: 'a', title: 'مهمة a', completed: false, listId: 'عام', priority: 'medium', subtasks: [], scheduledDate: TODAY, scheduledTime: '21:45', durationMin: 30, createdAt: 1, updatedAtMs: 1 },
      { id: 'b', title: 'مهمة b', completed: false, listId: 'عام', priority: 'medium', subtasks: [], scheduledDate: TODAY, scheduledTime: '22:15', durationMin: 15, createdAt: 1, updatedAtMs: 1 },
    ];

    const plan = planCascadeReplan({ placedBlocks: placed, lockedBlocks: [sleep], nowMin: 1305, bedtimeMin: 1350, wakeMin: 300, todayIso: TODAY });
    const applyPatches = buildCascadeTaskPatches(plan, { todayIso: TODAY, tomorrowIso: TOMORROW, overflowToTomorrow: true });
    const afterApply = applyCascadeTaskPatches(tasks, applyPatches);

    expect(afterApply[0]).toMatchObject({ scheduledDate: TODAY, scheduledTime: '22:00' });
    expect(afterApply[1]).toMatchObject({ scheduledDate: TOMORROW, scheduledTime: undefined });

    const undoPatches = buildCascadeUndoTaskPatches(plan.undoSnapshot, TODAY);
    const afterUndo = applyCascadeTaskPatches(afterApply, undoPatches);

    expect(afterUndo[0]).toMatchObject({ scheduledDate: TODAY, scheduledTime: '21:45' });
    expect(afterUndo[1]).toMatchObject({ scheduledDate: TODAY, scheduledTime: '22:15' });
  });
});

describe('variable cascade shifts', () => {
  const prayer = lockedBlock('prayer', 'prayer', 'صلاة الظهر', 650, 670);
  const placed = [taskItem('a', 600, 25), taskItem('b', 635, 15), taskItem('c', 710), taskItem('d', 735)];
  const input = { placedBlocks: placed, lockedBlocks: [prayer], nowMin: 600, bedtimeMin: 780, todayIso: TODAY };

  it.each([5, 75, 120])('respects locked time and fully restores tasks after a %i-minute shift', (shiftMin) => {
    const prayerBefore = { ...prayer };
    const plan = planCascadeReplan({ ...input, shiftMin });
    expect(plan.shiftMin).toBe(shiftMin);
    expect(prayer).toStrictEqual(prayerBefore);
    const removed = new Set(plan.overflow.map(({ item }) => item.id));
    const intervals = placed.filter(({ id }) => !removed.has(id)).map((item) => {
      const startMin = plan.moves.find((move) => move.item.id === item.id)?.nextStartMin ?? item.startMin;
      return { startMin, endMin: startMin + item.durationMin };
    });
    intervals.push(prayer);
    intervals.sort((a, b) => a.startMin - b.startMin);
    intervals.forEach(({ startMin, endMin }, index) => {
      expect(startMin).toBeGreaterThanOrEqual(intervals[index - 1]?.endMin ?? 0);
      expect(endMin).toBeLessThanOrEqual(input.bedtimeMin);
    });

    const tasks: DayTask[] = placed.map((item) => ({
      id: item.sourceId, title: item.title, completed: false, listId: 'عام', priority: 'medium',
      subtasks: [], scheduledDate: TODAY, scheduledTime: formatMinutes24h(item.startMin),
      durationMin: item.durationMin, createdAt: 1, updatedAtMs: 1, rolledOver: undefined,
    }));
    const patches = buildCascadeTaskPatches(plan, { todayIso: TODAY, tomorrowIso: TOMORROW, overflowToTomorrow: true });
    const shifted = applyCascadeTaskPatches(tasks, patches);
    expect(shifted).not.toEqual(tasks);
    expect(applyCascadeTaskPatches(shifted, buildCascadeUndoTaskPatches(plan.undoSnapshot, TODAY))).toStrictEqual(tasks);
  });

  it('can shift when a flexible item exists at every supported step', () => {
    for (let shiftMin = CASCADE_SHIFT_MIN; shiftMin <= CASCADE_SHIFT_MAX; shiftMin += CASCADE_SHIFT_STEP) {
      const plan = planCascadeReplan({ ...input, shiftMin });
      expect(plan.moves.length + plan.overflow.length, `shift ${shiftMin}`).toBeGreaterThan(0);
    }
  });
});
