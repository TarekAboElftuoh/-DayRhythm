import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildCalendarAndTaskAlarms, buildHabitAlarms } from './calendarHabitAlarms';
import { checkHabitReminders } from '../reminderCheckers/blockTaskHabitCheckers';
import type { UseRemindersEffectParams } from '../reminderCheckers/types';
import { input, sunBlock } from '../exactAlarmTestFixtures';
import { DISMISSED_KEYS_STORAGE_KEY } from '../alarmOccurrenceGuard';

afterEach(() => vi.unstubAllGlobals());

describe('calendar notification labels', () => {
  const block = { ...sunBlock, id: 'event_x', startMin: 600, categoryAr: '🗓️ موعد الفريق' };
  const alarmsFor = (description: string) => buildCalendarAndTaskAlarms(input({
    liveBlocks: [{ ...block, description }],
  }), {
    nowMs: 0, todayW: 4, snoozeMinutes: 5,
    msForMinuteToday: (minute) => minute * 60_000, isSilencedAt: () => false,
  }).alarms;

  it.each(['موعد الفريق', 'موعد الفريق ثم نقاش', '🗓️ موعد الفريق ثم نقاش'])(
    'uses the title emoji once and suppresses repeated descriptions (%s)',
    (description) => {
      const [alarm] = alarmsFor(description);
      expect(alarm.title).toBe('🗓️ موعد الفريق');
      expect(alarm.body).not.toContain('موعد الفريق');
    }
  );

  it('keeps independent description text', () => {
    expect(alarmsFor('📝 جدول الأعمال')[0].body).toContain('📝 جدول الأعمال');
  });
});

it.each([false, true])('suppresses completed and dismissed habits in both reminder paths (linked=%s)', (linked) => {
  const base = input();
  const mem = new Map<string, string>();
  const storage = { getItem: (key: string) => mem.get(key) ?? null, setItem: (key: string, val: string) => mem.set(key, val) };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', { localStorage: storage });
  const habit = { ...base.habits![0], fixedTime24: linked ? undefined : '10:00',
    magnet: linked ? { period: 'sleep' as const, edge: 'before' as const } : undefined };
  const plan = { ...base.dailyRhythmPlan, bedtimeMin: 1380, bedtimeAbsMin: 1380 };
  const ctx = { nowMs: 0, todayW: 4, snoozeMinutes: 5, msForMinuteToday: (m: number) => m * 60_000, isSilencedAt: () => false };
  const build = (h: typeof habit) => buildHabitAlarms({ ...base, dailyRhythmPlan: plan, habits: [h] }, ctx).alarms;
  const [alarm] = build(habit);
  expect(alarm).toBeDefined();
  const triggerTaskAlert = vi.fn();
  const check = (h: typeof habit) => checkHabitReminders({ ...base, dailyRhythmPlan: plan, habits: [h], triggerTaskAlert,
    nowTickMin: alarm.triggerAtMs / 60_000, firedReminderKeysRef: { current: new Set() },
  } as unknown as UseRemindersEffectParams, { todayIso: base.todayCairoIso, todayW: 4, canFireScheduled: () => true });
  const done = { ...habit, completedDates: [base.todayCairoIso] };
  expect(build(done)).toEqual([]);
  check(done);
  expect(triggerTaskAlert).not.toHaveBeenCalled();
  localStorage.setItem(DISMISSED_KEYS_STORAGE_KEY, JSON.stringify([alarm.occurrenceKey]));
  expect(alarm.occurrenceKey?.endsWith('_0')).toBe(linked);
  expect(build(habit)).toEqual([]);
  check(habit);
  expect(triggerTaskAlert).not.toHaveBeenCalled();
});

it('schedules a Thursday sleep habit on Friday and rebuilds the same occurrence after midnight', () => {
  const base = input();
  const evening = { ...base, habits: [{ ...base.habits![0], cadence: 'weekly' as const, daysOfWeek: [4],
    magnet: { period: 'sleep' as const, edge: 'before' as const } }],
    dailyRhythmPlan: { ...base.dailyRhythmPlan, bedtimeMin: 30, bedtimeAbsMin: 1470 } };
  const epoch = Date.parse('2026-01-01T00:00:00Z');
  const context = (days: number) => ({
    nowMs: epoch + days * 86_400_000, todayW: 4 + days, snoozeMinutes: 5, isSilencedAt: () => false,
    msForMinuteToday: (min: number) => epoch + (days * 1440 + min) * 60_000,
  });
  const alarms = buildHabitAlarms(evening, context(0)).alarms;
  expect(alarms).toHaveLength(1);
  expect(alarms[0].triggerAtMs).toBe(Date.parse('2026-01-02T00:15:00Z'));
  const morning = { ...evening, todayCairoIso: '2026-01-02',
    dailyRhythmPlan: { ...base.dailyRhythmPlan, previousBedtimeAbsMin: 1470 } };
  expect(buildHabitAlarms(morning, context(1)).alarms).toEqual(alarms);
  morning.habits = morning.habits.map((h) => ({ ...h, completedDates: [morning.todayCairoIso] }));
  expect(buildHabitAlarms(morning, context(1)).alarms).toEqual([]);
});

it('fires a post-midnight before-sleep reminder once on its actual civil date', () => {
  const base = input();
  const habit = { ...base.habits![0], cadence: 'weekly' as const, daysOfWeek: [4],
    magnet: { period: 'sleep' as const, edge: 'before' as const } };
  const fired = new Set<string>();
  const triggerTaskAlert = vi.fn(() => true);
  const run = (todayIso: string, todayW: number, nowTickMin: number, planPatch: Partial<typeof base.dailyRhythmPlan>) => {
    const params: UseRemindersEffectParams = {
      activeTimeZone: base.activeTimeZone, nowTickMin, waterRemindersEnabled: false,
      dailyRhythmPlan: { ...base.dailyRhythmPlan, ...planPatch }, hydrationToday: undefined,
      travelState: base.travelState, lowEnergyActive: false, prayers: base.prayers, medications: [],
      liveBlocks: [], habits: [habit], lifeProfile: { ...base.lifeProfile }, includePrayerAnchors: true,
      activeSanctuary: { type: 'none', labelAr: '', vibrateOnly: false }, quietMode: 'normal',
      firedReminderKeysRef: { current: fired }, acknowledgedBlockIdsRef: { current: new Set<string>() },
      triggerTaskAlert, handleLogWaterCup: vi.fn(), handleAcknowledgeAudioAlert: vi.fn(),
    };
    checkHabitReminders(params, {
      todayIso, todayW,
      canFireScheduled: (_key, min, lag) => nowTickMin >= min && nowTickMin <= min + lag,
    });
  };
  run('2026-01-01', 4, 15, { bedtimeMin: 30, bedtimeAbsMin: 1470 });
  expect(triggerTaskAlert).not.toHaveBeenCalled();
  run('2026-01-02', 5, 15, { previousBedtimeAbsMin: 1470 });
  run('2026-01-02', 5, 15, { previousBedtimeAbsMin: 1470 });
  expect(triggerTaskAlert).toHaveBeenCalledTimes(1);
});
