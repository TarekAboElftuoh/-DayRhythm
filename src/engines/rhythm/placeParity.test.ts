/** List, grid, alarms and Tomorrow must agree on whether a timed habit is placed, and when. */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit, GeoLocation } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { buildHabitAlarms } from '../../app/exactAlarms/calendarHabitAlarms';
import type { BuildExactAlarmsInput } from '../../app/exactAlarms/types';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { buildDayContext } from './dayContext';
import { resolvePinnedSlots } from './habitPriority';
import { ISO, linked, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';
import { buildTomorrowTimeline } from './tomorrowTimeline';

const habit = (id: string, extra: Partial<DynamicHabit>): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'duha', durationMin: 15, completedDates: [], ...extra,
});
const habits: DynamicHabit[] = [
  habit('movedOk', { dailyOverrides: { [ISO]: { startMin: 990 } } }),
  habit('movedIntoPrayer', { dailyOverrides: { [ISO]: { startMin: 725 } } }),
  habit('fixedOk', { fixedTime24: '10:30' }),
  habit('fixedIntoSleep', { fixedTime24: '02:00' }),
  habit('fixedOnEvent', { fixedTime24: '09:00' }),
  habit('loser', { fixedTime24: '10:35', lockMerge: true }),
  linked('linkedOk', 'asr', 'after'),
  linked('linkedBlocked', 'sun-evening', 'after', { durationMin: 30 }),
  linked('wake', 'wake', 'after', { durationMin: 10 }),
  linked('sleep', 'sleep', 'before'),
];
const event = {
  id: 'e', emojiPair: '📅', categoryAr: 'موعد', categoryEn: 'e', startMin: 540, durationMin: 30,
  minDurationMin: 5, isAnchor: false, travelGroup: 'B_WORK' as const, canShiftEvening: false, completed: false, deleted: false,
};

describe('placement parity', () => {
  it('list, grid and alarms agree, with an event under a fixed time', () => {
    const args = { habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions };
    const pinned = resolvePinnedSlots(args);
    const list = resolveHabitsForDay({ ...args, occupiedBlocks: [event] });
    const model = buildDayTimelineModel({ ...args, blocks: [event] });
    const alarms = buildHabitAlarms(
      { habits, resolvedHabits: list, todayCairoIso: ISO, prayers, dailyRhythmPlan: plan, lifeProfile: profile, sunlightSessions: sunSessions, lowEnergyActive: false } as unknown as BuildExactAlarmsInput,
      { nowMs: 0, todayW: 2, snoozeMinutes: 5, msForMinuteToday: (m) => (m + 1) * 60_000, isSilencedAt: () => false }
    ).alarms;
    for (const h of habits) {
      const slot = pinned.get(h.id)!;
      const at = slot.blocked ? null : slot.startMin;
      const alarm = alarms.find((a) => a.id.startsWith(`habit_${ISO}_${h.id}_`));
      expect({
        list: list.find((r) => r.habit.id === h.id)?.slot?.startMin ?? null,
        grid: model.placedBlocks.find((p) => p.habitId === h.id)?.startMin ?? null,
        alarm: alarm ? alarm.triggerAtMs / 60_000 - 1 : null,
      }, h.id).toEqual({ list: at, grid: at, alarm: at });
    }
    const blocked = habits.filter((h) => pinned.get(h.id)!.blocked).map((h) => h.id);
    // This day's wake (05:00) is still inside Fajr, so the wake link is blocked too.
    expect(blocked).toEqual(['movedIntoPrayer', 'fixedIntoSleep', 'loser', 'linkedBlocked', 'wake']);
  });

  it('Tomorrow places the same habits at the same minutes as that day itself', () => {
    const location: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: 'Africa/Cairo' };
    const people = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [] };
    const timed = [habit('f', { fixedTime24: '10:30' }), linked('p', 'dhuhr', 'after'), linked('s', 'sun-morning', 'after'), linked('z', 'sleep', 'before')];
    const iso = '2027-03-02';
    const tomorrow = buildTomorrowTimeline({ tomorrowIso: iso, location, timeZone: 'Africa/Cairo', habits: timed, profile: people, sunSettings: DEFAULT_SUNLIGHT_SETTINGS });
    const day = buildDayContext({ iso, location, timeZone: 'Africa/Cairo', profile: people, sunSettings: DEFAULT_SUNLIGHT_SETTINGS });
    const list = resolveHabitsForDay({ habits: timed, prayers: day.prayers, plan: day.plan, profile: people, todayIso: iso, weekday: day.weekday, sunSessions: day.sunSessions });
    for (const r of list) {
      expect(tomorrow.model.placedBlocks.find((p) => p.habitId === r.habit.id)?.startMin ?? null, r.habit.id).toBe(r.slot?.startMin ?? null);
    }
    expect(list.some((r) => r.slot)).toBe(true);
  });
});
