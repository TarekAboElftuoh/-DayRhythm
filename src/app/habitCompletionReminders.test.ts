import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import { buildHabitAlarms } from './exactAlarms/calendarHabitAlarms';
import { input, prayers } from './exactAlarmTestFixtures';
import { useHabitHandlers } from './useHabitHandlers';
import { HABIT_COMPLETE_EVENT } from './completeAlertItem';
import { isOccurrenceDismissed } from './alarmOccurrenceGuard';
import { HABIT_REMINDERS_CLEARED_EVENT } from './habitAlarmOccurrences';
import { enqueueAlert, queuedAlertCount, removeQueuedAlerts } from './alertQueue';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';

vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useCallback: (fn: unknown) => fn, useEffect: (fn: () => void) => void fn(),
}));
vi.mock('../services/spircClient', () => ({ sendEntityDiff: vi.fn() }));

beforeEach(() => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage }));
});
afterEach(() => { removeQueuedAlerts(() => true); vi.unstubAllGlobals(); vi.useRealTimers(); });

const at = (time: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`2026-01-01T${time}:00Z`) });

it.each(['toggle', 'alert'])('clears all known occurrences on %s completion', (source) => {
  at('12:00');
  const dateIso = getDateIsoInTimeZone('UTC');
  const base = input({ todayCairoIso: dateIso });
  const habit = { ...base.habits![0], fixedTime24: '10:00' };
  const habitsRef = { current: [habit] } as Parameters<typeof useHabitHandlers>[0]['habitsRef'];
  const build = (time: string) => buildHabitAlarms({ ...base, habits: [{ ...habit, fixedTime24: time }] }, {
    nowMs: 0, todayW: 4, snoozeMinutes: 5, msForMinuteToday: (m) => m * 60_000, isSilencedAt: () => false,
  }).alarms[0].occurrenceKey;
  const keys = [build('10:00'), build('10:30')];
  enqueueAlert({ item: { id: 'snoozed-habit', habitId: habit.id } as PersistentAlertItem });
  const clear = vi.fn();
  window.addEventListener(HABIT_REMINDERS_CLEARED_EVENT, clear);
  const handlers = useHabitHandlers({ activeTimeZone: 'UTC', habitsRef, setHabits: vi.fn(), showToast: vi.fn(),
    pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true });
  if (source === 'toggle') handlers.handleToggleHabitToday(habit.id);
  else for (let tap = 0; tap < 2; tap++) window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: { habitId: habit.id } }));
  expect(habitsRef.current[0].completedDates).toEqual([dateIso]);
  expect(keys.every(isOccurrenceDismissed)).toBe(true);
  expect(queuedAlertCount()).toBe(0);
  expect(clear).toHaveBeenCalled();
});

it.each([
  ['fixed-time', { fixedTime24: '17:00' }],
  ['magnet', { anchor: 'after-wake', magnet: { period: 'dhuhr', edge: 'after' } }],
] as const)('undo re-arms a %s reminder that has not rung yet', (_name, fields) => {
  at('09:00');
  const base = input({ todayCairoIso: '2026-01-01', prayers: prayers.map((pr) => ({ ...pr, isObligatory: pr.id !== 'sunrise' })) });
  const habitsRef = { current: [{ ...base.habits![0], id: `undo-${_name}`, ...fields }] } as
    Parameters<typeof useHabitHandlers>[0]['habitsRef'];
  const build = () => buildHabitAlarms({ ...base, habits: habitsRef.current }, {
    nowMs: 9 * 3_600_000, todayW: 4, snoozeMinutes: 5, msForMinuteToday: (m) => m * 60_000, isSilencedAt: () => false,
  }).alarms;
  const [alarm] = build();
  const cleared = vi.fn();
  window.addEventListener(HABIT_REMINDERS_CLEARED_EVENT, (ev) => cleared((ev as CustomEvent<{ keys: string[] }>).detail.keys));
  const handlers = useHabitHandlers({ activeTimeZone: 'UTC', habitsRef, setHabits: vi.fn(), showToast: vi.fn(),
    pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true });
  handlers.handleToggleHabitToday(habitsRef.current[0].id);
  expect(build()).toHaveLength(0);
  expect(cleared).toHaveBeenLastCalledWith([]);
  expect(isOccurrenceDismissed(alarm.occurrenceKey)).toBe(false);
  handlers.handleToggleHabitToday(habitsRef.current[0].id);
  expect(build()).toHaveLength(1);
});
