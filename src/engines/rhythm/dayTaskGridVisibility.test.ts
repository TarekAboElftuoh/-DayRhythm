import { describe, expect, it } from 'vitest';
import type { DynamicHabit, GeoLocation, LifeProfile } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../lifeRhythmEngine';
import { ISO, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { gridTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn, type DayTaskLike } from './dayTaskTimeline';
import { buildDayTimelineModel } from './timelineBuilder';
import { buildTomorrowTimeline } from './tomorrowTimeline';
import { withSystemTasks } from '../../components/timeline/gridVisibility';

const TZ = 'Africa/Cairo';
const CAIRO: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: TZ };
const FRI = '2026-12-04';

const habit = (id: string, extra: Partial<DynamicHabit> = {}): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 30, completedDates: [], ...extra,
});

const buildToday = (tasks: DayTaskLike[], habits: DynamicHabit[] = []) =>
  buildDayTimelineModel({
    prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions, timeZone: TZ, habits,
    dayTasks: gridTasks(selectTimedDayTasksOn(tasks, ISO)),
    untimedDayTasks: gridTasks(selectUntimedDayTasksOn(tasks, ISO)),
  });

describe('dayTaskTimeline selectors & gridTasks', () => {
  const sample: DayTaskLike[] = [
    { id: 'g1', title: 'عادي', completed: false, scheduledDate: ISO, scheduledTime: '10:00', durationMin: 20 },
    { id: 's1', title: 'نظام', completed: false, scheduledDate: ISO, scheduledTime: '11:00', durationMin: 15, gridVisibility: 'system' },
    { id: 'h1', title: 'مخفي', completed: false, scheduledDate: ISO, scheduledTime: '12:00', durationMin: 10, gridVisibility: 'hidden' },
    { id: 'ug', title: 'غير موقت عادي', completed: false, scheduledDate: ISO },
    { id: 'uh', title: 'غير موقت مخفي', completed: false, scheduledDate: ISO, gridVisibility: 'hidden' },
  ];

  it('selectors pass gridVisibility through without filtering hidden tasks', () => {
    const timed = selectTimedDayTasksOn(sample, ISO);
    expect(timed.map((t) => [t.id, t.gridVisibility])).toEqual([
      ['g1', undefined],
      ['s1', 'system'],
      ['h1', 'hidden'],
    ]);
    const untimed = selectUntimedDayTasksOn(sample, ISO);
    expect(untimed.map((t) => [t.id, t.gridVisibility])).toEqual([
      ['ug', undefined],
      ['uh', 'hidden'],
    ]);
  });

  it('gridTasks drops hidden items and keeps grid and system items', () => {
    expect(gridTasks(selectTimedDayTasksOn(sample, ISO)).map((t) => t.id)).toEqual(['g1', 's1']);
    expect(gridTasks(selectUntimedDayTasksOn(sample, ISO)).map((t) => t.id)).toEqual(['ug']);
  });
});

describe('timeline placement & systemTask visibility', () => {
  it('marks system tasks with systemTask: true and still reserves their span from habits', () => {
    const freeStart = buildToday([], [habit('h')]).placedBlocks.find((p) => p.habitId === 'h')!.startMin;
    const hh = String(Math.floor(freeStart / 60)).padStart(2, '0');
    const mm = String(freeStart % 60).padStart(2, '0');
    const tasks: DayTaskLike[] = [
      { id: 'sys1', title: 'تذكير نظام', completed: false, scheduledDate: ISO, scheduledTime: `${hh}:${mm}`, durationMin: 30, gridVisibility: 'system' },
    ];
    const model = buildToday(tasks, [habit('h')]);
    const sysPlaced = model.placedBlocks.find((p) => p.dayTaskId === 'sys1');
    const hPlaced = model.placedBlocks.find((p) => p.habitId === 'h')!;
    expect(sysPlaced?.systemTask).toBe(true);
    expect(hPlaced.startMin >= freeStart + 30 || hPlaced.endMin <= freeStart).toBe(true);
  });

  it('excludes hidden untimed tasks from unplacedBlocks', () => {
    const tasks: DayTaskLike[] = [
      { id: 'u-vis', title: 'مرئي', completed: false, scheduledDate: ISO },
      { id: 'u-hid', title: 'مخفي', completed: false, scheduledDate: ISO, gridVisibility: 'hidden' },
    ];
    const model = buildToday(tasks);
    expect(model.unplacedBlocks.map((u) => u.dayTaskId)).toEqual(['u-vis']);
  });

  it('buildTomorrowTimeline excludes hidden timed and untimed tasks', () => {
    const tomorrowProfile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [] };
    const { model } = buildTomorrowTimeline({
      tomorrowIso: FRI, location: CAIRO, timeZone: TZ, profile: tomorrowProfile,
      dayTasks: [
        { id: 't-grid', title: 'grid', completed: false, scheduledDate: FRI, scheduledTime: '10:00' },
        { id: 't-sys', title: 'sys', completed: false, scheduledDate: FRI, scheduledTime: '11:00', gridVisibility: 'system' },
        { id: 't-hid', title: 'hid', completed: false, scheduledDate: FRI, scheduledTime: '14:00', gridVisibility: 'hidden' },
        { id: 'u-grid', title: 'u-grid', completed: false, scheduledDate: FRI },
        { id: 'u-hid', title: 'u-hid', completed: false, scheduledDate: FRI, gridVisibility: 'hidden' },
      ],
    });
    expect(model.placedBlocks.map((p) => p.dayTaskId).filter(Boolean)).toEqual(['t-grid', 't-sys']);
    expect(model.placedBlocks.find((p) => p.dayTaskId === 't-sys')?.systemTask).toBe(true);
    expect(model.unplacedBlocks.map((u) => u.dayTaskId).filter(Boolean)).toEqual(['u-grid']);
  });

  it('withSystemTasks preserves reference when unchanged and strips systemTask blocks when hidden', () => {
    const baseModel = buildToday([
      { id: 'g1', title: 'عادي', completed: false, scheduledDate: ISO, scheduledTime: '10:00', durationMin: 15 },
    ]);
    expect(withSystemTasks(baseModel, true)).toBe(baseModel);
    expect(withSystemTasks(baseModel, false)).toBe(baseModel);

    const withSys = buildToday([
      { id: 'g1', title: 'عادي', completed: false, scheduledDate: ISO, scheduledTime: '10:00', durationMin: 15 },
      { id: 's1', title: 'نظام', completed: false, scheduledDate: ISO, scheduledTime: '11:00', durationMin: 15, gridVisibility: 'system' },
    ]);
    expect(withSystemTasks(withSys, true)).toBe(withSys);
    const filtered = withSystemTasks(withSys, false);
    expect(filtered).not.toBe(withSys);
    expect(filtered.placedBlocks.map((p) => p.dayTaskId)).toEqual(['g1']);
  });
});
