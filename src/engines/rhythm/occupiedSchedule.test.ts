import { describe, expect, it } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { buildTomorrowTimeline } from './tomorrowTimeline';
import {
  buildOccupiedScheduleBlocks,
  buildVisibleTomorrowModel,
  evaluateEventSlotConflict,
  resolveTargetDaySchedule,
} from './occupiedSchedule';
import type { DayTimelinePlacedItem } from './timelineTypes';
import type { DynamicHabit, GoogleCalendarEventItem } from '../../types/dayrhythm';

const TZ = 'Africa/Cairo';
const LOCATION = {
  id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: TZ,
};
const TODAY = '2026-12-03'; // Thursday
const TOMORROW = '2026-12-04'; // Friday (Jumu'ah)

const placed = (patch: Partial<DayTimelinePlacedItem> = {}): DayTimelinePlacedItem => ({
  id: 'placed_1',
  sourceId: 'src_1',
  kind: 'event',
  title: 'مراجعة',
  emoji: '📌',
  startMin: 600,
  endMin: 660,
  durationMin: 60,
  completed: false,
  energyCategory: 'light',
  ...patch,
});

describe('1A1 occupiedSchedule — Tomorrow plan & occupied list parity', () => {
  it('APP-7: hides completed items visually on tomorrow while keeping them occupied for editor checks', () => {
    const doneTask = {
      id: 'dt_done',
      title: 'مهمة منجزة مبكراً',
      scheduledDate: TOMORROW,
      scheduledTime: '10:00',
      durationMin: 60,
      completed: true,
      createdAt: 1,
      updatedAt: 1,
    };
    const activeTask = {
      id: 'dt_open',
      title: 'مهمة مفتوحة',
      scheduledDate: TOMORROW,
      scheduledTime: '08:30',
      durationMin: 45,
      completed: false,
      createdAt: 1,
      updatedAt: 1,
    };

    const built = buildTomorrowTimeline({
      tomorrowIso: TOMORROW,
      location: LOCATION,
      timeZone: TZ,
      profile: DEFAULT_LIFE_PROFILE,
      dayTasks: [doneTask, activeTask],
    });
    const visible = buildVisibleTomorrowModel(built.model);
    const openPlacedId = built.model.placedBlocks.find((p) => p.dayTaskId === 'dt_open')?.id ?? '';
    const donePlacedId = built.model.placedBlocks.find((p) => p.dayTaskId === 'dt_done')?.id ?? '';
    const occupied = buildOccupiedScheduleBlocks(built.model.placedBlocks, { excludeId: openPlacedId });

    expect(visible.placedBlocks.some((p) => p.dayTaskId === 'dt_done')).toBe(false);
    expect(visible.placedBlocks.some((p) => p.dayTaskId === 'dt_open')).toBe(true);
    expect(donePlacedId).toBeTruthy();
    expect(occupied.some((b) => b.id === donePlacedId && b.completed)).toBe(true);
    expect(occupied.some((b) => b.id === openPlacedId)).toBe(false);
  });

  it('LEAD-1: tomorrow event conflict uses tomorrow prayers/plan and tomorrow occupied blocks (not today or empty)', () => {
    const todayBuilt = buildTomorrowTimeline({
      tomorrowIso: TODAY,
      location: LOCATION,
      timeZone: TZ,
      profile: DEFAULT_LIFE_PROFILE,
    });
    const todayPrayers = todayBuilt.prayers;
    const todayPlan = todayBuilt.plan;

    const tomorrowEvent: GoogleCalendarEventItem = {
      id: 'ev_tom',
      summary: 'اجتماع الفريق',
      start: `${TOMORROW}T10:00:00+02:00`,
      end: `${TOMORROW}T11:00:00+02:00`,
      description: '',
    };
    const completedTomorrowTask = {
      id: 'dt_tom_done',
      title: 'تقرير جاهز',
      scheduledDate: TOMORROW,
      scheduledTime: '15:30',
      durationMin: 45,
      completed: true,
      createdAt: 1,
      updatedAt: 1,
    };

    const resolved = resolveTargetDaySchedule({
      targetDateIso: TOMORROW,
      todayIso: TODAY,
      today: { prayers: todayPrayers, plan: todayPlan, placedBlocks: [], lockedBlocks: [] },
      future: {
        timeZone: TZ,
        profile: DEFAULT_LIFE_PROFILE,
        calendarEvents: [tomorrowEvent],
        dayTasks: [completedTomorrowTask],
      },
    });
    expect(resolved.plan.weekday).toBe(5); // Friday, not Thursday (4)

    const onEvent = evaluateEventSlotConflict({
      targetDateIso: TOMORROW,
      todayIso: TODAY,
      today: { prayers: todayPrayers, plan: todayPlan, placedBlocks: [], lockedBlocks: [] },
      future: {
        timeZone: TZ,
        profile: DEFAULT_LIFE_PROFILE,
        calendarEvents: [tomorrowEvent],
        dayTasks: [completedTomorrowTask],
      },
      time24: '10:15',
      durationMinutes: 30,
      allowOverlap: false,
      profile: DEFAULT_LIFE_PROFILE,
    });
    expect(onEvent.conflict.hasConflict).toBe(true);
    expect(onEvent.occupiedBlocks.some((b) => b.startMin === 600)).toBe(true);

    const onCompletedTask = evaluateEventSlotConflict({
      targetDateIso: TOMORROW,
      todayIso: TODAY,
      today: { prayers: todayPrayers, plan: todayPlan, placedBlocks: [], lockedBlocks: [] },
      future: {
        timeZone: TZ,
        profile: DEFAULT_LIFE_PROFILE,
        calendarEvents: [tomorrowEvent],
        dayTasks: [completedTomorrowTask],
      },
      time24: '15:40',
      durationMinutes: 30,
      allowOverlap: false,
      profile: DEFAULT_LIFE_PROFILE,
    });
    expect(onCompletedTask.conflict.hasConflict).toBe(true);
    expect(onCompletedTask.occupiedBlocks.some((b) => b.startMin === 15 * 60 + 30 && b.completed)).toBe(true);
  });

  it('excludes background items, reminder-only habits, excluded self, and allowed overlaps', () => {
    const reminderHabit: DynamicHabit = {
      id: 'h_rem', title: 'أذكار', status: 'active', anchor: 'after-fajr', durationMin: 0, completedDates: [], reminderOnly: true,
    };
    const items = [
      placed({ id: 'self', startMin: 540, durationMin: 30 }),
      placed({ id: 'done_real', startMin: 600, durationMin: 45, completed: true }),
      placed({ id: 'water_bg', emoji: '💧', title: 'كوب ماء', startMin: 660, durationMin: 10 }),
      placed({ id: 'rem', kind: 'habit', habit: reminderHabit, startMin: 700, durationMin: 0 }),
    ];

    const occupied = buildOccupiedScheduleBlocks(items, { excludeId: 'self' });
    expect(occupied.map((b) => b.id)).toEqual(['done_real']);
    expect(buildOccupiedScheduleBlocks(items, { allowOverlap: true })).toEqual([]);
  });
});
