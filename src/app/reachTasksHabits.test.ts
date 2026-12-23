import { expect, it, vi } from 'vitest';
import { applyHabitActions } from './applyHabitActions';
import { planDayTaskActions } from './dayTaskActions';
import { executeDayTaskActions } from './useDayTaskActionExecutor';
import type { HabitActionProposal } from '../types/dayrhythm';

const today = '2026-12-23';
const add = { operation: 'add', title: 'قراءة' } as const;

it('applies cadence and bounded prayer magnet, then replaces it with a fixed clock', () => {
  const { next } = applyHabitActions([], [{ ...add, cadence: 'biweekly', upcomingLeadDays: 3,
    magnet: { period: 'asr', edge: 'after', offsetMin: 100, untilPeriod: 'maghrib', untilOffsetMin: 5 },
    lockMerge: true, reminderOnly: true, suhoorPolicy: 'skip-fasting' }], today);
  expect(next[0]).toMatchObject({ cadence: 'biweekly', biweeklyStartIso: today, upcomingLeadDays: 3,
    magnet: { period: 'asr', offsetMin: 60, untilPeriod: 'maghrib', untilOffsetMin: 5 },
    lockMerge: true, reminderOnly: true, suhoorPolicy: 'skip-fasting' });
  const [updated] = applyHabitActions(next, [{ ...add, operation: 'update', fixedTime24: '15:30',
    intervalDays: 400 }], today).next;
  expect(updated).toMatchObject({ fixedTime24: '15:30', cadence: 'monthly', intervalDays: 365, intervalStartIso: today });
  expect(updated.magnet).toBeUndefined();
});

it('preserves the habit guard and refuses invalid proposals', () => {
  expect(applyHabitActions([], [add], today, () => 'blocked').next).toEqual([]);
  for (const extra of [{ fixedTime24: '25:00' }, { magnet: { period: 'wake', edge: 'before' } },
    { intervalStartIso: '2026-02-30' }, { prayerDurations: {} }]) {
    const action = { ...add, ...extra } as HabitActionProposal;
    expect(applyHabitActions([], [action], today).refused).toHaveLength(1);
  }
});

it('passes visibility, emoji and completion based recurrence through task creation', () => {
  const action = { operation: 'create', title: 'read', gridVisibility: 'hidden', emoji: '📖',
    recurrence: { freq: 'weekly', interval: 2, basis: 'completion' } } as const;
  const { writes } = planDayTaskActions([action], [], 100);
  expect(writes[0]).toMatchObject({ task: { gridVisibility: 'hidden', emoji: '📖', recurrence: action.recurrence } });
  expect(() => planDayTaskActions([{ ...action, emoji: 'abc' }], [], 100)).toThrow();
  expect(() => planDayTaskActions([{ ...action, scheduledDate: '2027-02-29' }], [], 100)).toThrow();
});

it('preflights lists before issuing store writes and protects the default', () => {
  const store = { tasks: [], lists: ['عام'], addList: vi.fn(), removeList: vi.fn(), renameList: vi.fn(),
    upsert: vi.fn(), remove: vi.fn(), patch: vi.fn() };
  const create = { operation: 'create_list', listName: 'work' } as const;
  expect(() => executeDayTaskActions(store, [create, create])).toThrow();
  expect(() => executeDayTaskActions(store, [{ operation: 'delete_list', listName: 'عام' }])).toThrow();
  expect(store.addList).not.toHaveBeenCalled();
  executeDayTaskActions(store, [create, { operation: 'rename_list', listName: 'work', newName: 'home' },
    { operation: 'delete_list', listName: 'home' }]);
  expect(store.addList).toHaveBeenCalledWith('work');
  expect(store.renameList).toHaveBeenCalledWith('work','home');
  expect(store.removeList).toHaveBeenCalledWith('home');
});
