/** A habit alert confirmed after midnight belongs to its own evening, and the next evening still rings. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildHabitAlarms } from '../../../app/exactAlarms/calendarHabitAlarms';
import { input } from '../../../app/exactAlarmTestFixtures';
import { useHabitHandlers } from '../../../app/useHabitHandlers';
import { completeAlertItem, HABIT_COMPLETE_EVENT, habitCompleteDetail, type CompleteAlertDeps } from '../../../app/completeAlertItem';
import { habitDatesFromAlert } from '../../rhythm/habitOccurrenceDate';
import { HABIT_REMINDERS_CLEARED_EVENT } from '../../../app/habitAlarmOccurrences';
import { addDaysIso } from '../../hydration/hydrationDays';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';
import type { PersistentAlertItem } from '../../../components/PersistentAlertOverlay';

vi.mock('react', async (original) => ({ ...await original<typeof import('react')>(),
  useCallback: (fn: unknown) => fn, useEffect: (fn: () => void) => void fn(),
}));
vi.mock('../../../services/spircClient', () => ({ sendEntityDiff: vi.fn() }));

const ID = 'hab_late';
/** Home after midnight: bedtime is 01:00 every night. */
const EVENING_SHIFT = { workEnabled: true, workStart24: '16:00', workEnd24: '00:30', workDays: [0, 1, 2, 3, 4, 5, 6] };
beforeEach(() => {
  const mem = new Map<string, string>();
  const storage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) };
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage: storage }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const now = (iso: string, time: string) => vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${iso}T${time}:00Z`) });

describe('habit confirmed after midnight', () => {
  it('reads the evening and the civil day out of the alarm', () => {
    expect(habitDatesFromAlert(ID, { occurrenceKey: `habit_${ID}@2026-06-01_2026-06-02_15` }))
      .toEqual({ creditIso: '2026-06-01', occurrenceIso: '2026-06-02' });
    expect(habitDatesFromAlert(ID, { occurrenceKey: `habit_${ID}_2026-06-01_1375` }))
      .toEqual({ creditIso: '2026-06-01', occurrenceIso: '2026-06-01' });
    expect(habitDatesFromAlert(ID, { alarmId: `habit_2026-06-02_${ID}@2026-06-01_15` }))
      .toEqual({ creditIso: '2026-06-01', occurrenceIso: '2026-06-02' });
    expect(habitDatesFromAlert(ID, { occurrenceKey: 'habit_other_2026-06-01_15' })).toBeUndefined();
    expect(habitDatesFromAlert(ID, {})).toBeUndefined();
  });

  it('a 22:55 habit confirmed at 00:05 every night rings all 14 nights and is credited to each', () => {
    const base = input({ todayCairoIso: '2026-06-01' });
    const habitsRef = { current: [{ ...base.habits![0], id: ID, fixedTime24: '22:55', durationMin: 5, completedDates: [] }] } as
      unknown as Parameters<typeof useHabitHandlers>[0]['habitsRef'];
    useHabitHandlers({ activeTimeZone: 'UTC', habitsRef, setHabits: vi.fn(), showToast: vi.fn(),
      pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true });
    const cleared = vi.fn();
    window.addEventListener(HABIT_REMINDERS_CLEARED_EVENT, (e) => cleared((e as CustomEvent).detail.dateIso));
    const deps = { completeHabit: (id: string, dates?: Parameters<typeof habitCompleteDetail>[1]) =>
      void window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: habitCompleteDetail(id, dates) })) } as unknown as CompleteAlertDeps;
    const nights = Array.from({ length: 14 }, (_, i) => addDaysIso('2026-06-01', i));
    for (const iso of nights) {
      now(iso, '22:00');
      const { alarms } = buildHabitAlarms({ ...base, todayCairoIso: iso, habits: habitsRef.current }, {
        nowMs: 22 * 3_600_000, todayW: new Date(`${iso}T00:00:00Z`).getUTCDay(), snoozeMinutes: 5,
        msForMinuteToday: (m) => m * 60_000, isSilencedAt: () => false,
      });
      expect(alarms, iso).toHaveLength(1);
      now(addDaysIso(iso, 1), '00:05');
      completeAlertItem({ id: alarms[0].id, habitId: ID, occurrenceKey: alarms[0].occurrenceKey } as PersistentAlertItem, deps);
      expect(cleared).toHaveBeenLastCalledWith(iso);
    }
    expect(habitsRef.current[0].completedDates).toEqual(nights);
  });

  it('a habit before a 01:00 bedtime rings once a night and is credited to its own evening', () => {
    const base = input({ activeTimeZone: TZ });
    const habitsRef = { current: [{ ...base.habits![0], id: ID, cadence: 'daily', anchor: 'before-sleep', durationMin: 10,
      magnet: { period: 'sleep', edge: 'before' }, completedDates: [] }] } as unknown as Parameters<typeof useHabitHandlers>[0]['habitsRef'];
    useHabitHandlers({ activeTimeZone: TZ, habitsRef, setHabits: vi.fn(), showToast: vi.fn(),
      pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true });
    const deps = { completeHabit: (id: string, dates?: Parameters<typeof habitCompleteDetail>[1]) =>
      void window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: habitCompleteDetail(id, dates) })) } as unknown as CompleteAlertDeps;
    const profile = { ...dayOf('2026-06-01', EVENING_SHIFT).profile, enableWakeAlarm: false };
    for (let i = 0; i < 14; i++) {
      const iso = addDaysIso('2026-06-01', i);
      const { plan, prayers, weekday } = dayOf(iso, EVENING_SHIFT);
      const midnight = zonedMinuteToEpochMs(iso, 0, TZ);
      vi.useFakeTimers({ toFake: ['Date'], now: midnight });
      const { alarms } = buildHabitAlarms({ ...base, todayCairoIso: iso, lifeProfile: profile, dailyRhythmPlan: plan, prayers, habits: habitsRef.current }, {
        nowMs: midnight, todayW: weekday, snoozeMinutes: 5,
        msForMinuteToday: (m) => zonedMinuteToEpochMs(iso, m, TZ), isSilencedAt: () => false,
      });
      const tonight = alarms.filter((a) => a.triggerAtMs < midnight + 3 * 3_600_000);
      expect(tonight, iso).toHaveLength(1);
      vi.setSystemTime(tonight[0].triggerAtMs + 60_000);
      completeAlertItem({ id: tonight[0].id, habitId: ID, occurrenceKey: tonight[0].occurrenceKey } as PersistentAlertItem, deps);
      expect(habitsRef.current[0].completedDates.at(-1), iso).toBe(addDaysIso(iso, -1));
    }
    expect(habitsRef.current[0].completedDates).toHaveLength(14);
  });

  it('never credits a day that has not come yet', () => {
    now('2026-06-02', '00:05');
    const habitsRef = { current: [{ ...input({}).habits![0], id: ID, completedDates: [] }] } as
      unknown as Parameters<typeof useHabitHandlers>[0]['habitsRef'];
    useHabitHandlers({ activeTimeZone: 'UTC', habitsRef, setHabits: vi.fn(), showToast: vi.fn(),
      pushToTasksVaultImmediately: async () => {}, pushFullCloudBackupImmediately: async () => true });
    window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: { habitId: ID, creditIso: '2026-06-09', occurrenceIso: '2026-06-09' } }));
    expect(habitsRef.current[0].completedDates).toEqual(['2026-06-02']);
  });
});
