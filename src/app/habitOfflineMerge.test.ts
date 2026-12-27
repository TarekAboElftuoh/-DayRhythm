/** Phone + PC offline: habit progress merges, and day rollover never reopens a completed task. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AccountHydration } from './accountHydration';
import { applyRemoteHabits, HABITS_MERGED_EVENT } from './applyRemoteHabits';
import { hasUnseenHabit, mergeHabit, stampHabitChanges } from '../utils/habitMerge';
import { sanitizeDynamicHabit } from '../firebase/sanitizeHabit';
import { storeHabitsUpdatedAt } from '../utils/deletedHabits';
import { applyRollover, migrateDayTask, stampTask, toDoc } from '../components/dashboard/dayTaskModel';
import { mergeFirestoreSnapshot } from '../components/dashboard/dayTaskLww';
import type { DynamicHabit } from '../types/dayrhythm';

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v); },
  });
  vi.stubGlobal('window', new EventTarget());
});

const habit = (id: string, extra: Partial<DynamicHabit> = {}) =>
  sanitizeDynamicHabit({ id, title: id, completedDates: [], ...extra });
const edit = (h: DynamicHabit, changes: Partial<DynamicHabit>, at: number) =>
  stampHabitChanges([h], [{ ...h, ...changes }], at)[0];

describe('habits edited on two offline devices', () => {
  const start = habit('walk');
  const read = habit('read');
  const phone = [edit(start, { completedDates: ['2026-12-21'] }, 2000), read];
  const pc = [edit(start, { title: 'Walk far' }, 1500), edit(read, { completedDates: ['2026-12-22'] }, 1000)];

  it('keeps both sides after reconnect and writes the result back once', () => {
    const state = { current: phone };
    const ctx = {
      habitsRef: state, lastSyncedHabitsSigRef: { current: '' }, setHabits: vi.fn(), HABITS_STORAGE_KEY: 'h',
    };
    const apply = (fields: Record<string, unknown>) => applyRemoteHabits(fields, ctx);
    const pushed = vi.fn();
    window.addEventListener(HABITS_MERGED_EVENT, pushed);
    storeHabitsUpdatedAt(2000);
    const session = new AccountHydration('u1');
    session.applyFields({ habits: phone, habitsUpdatedAt: 2000 }, () => {});
    session.applyBaseline({}, apply);
    session.firestore({ habits: pc, habitsUpdatedAt: 1500, updatedAtMs: 1500 }, apply);
    expect(state.current.map((h) => [h.title, h.completedDates])).toEqual([
      ['Walk far', ['2026-12-21']], ['read', ['2026-12-22']],
    ]);
    expect(pushed).toHaveBeenCalledOnce();
    session.firestore({ habits: state.current, habitsUpdatedAt: 9000, updatedAtMs: 9000 }, apply);
    expect(pushed).toHaveBeenCalledOnce();
  });

  it('lets a newer undo stay undone, on either side of the merge', () => {
    const done = edit(start, { completedDates: ['2026-12-21'] }, 1000);
    const undone = sanitizeDynamicHabit(edit(done, { completedDates: [] }, 2000));
    expect(mergeHabit(done, undone).completedDates).toEqual([]);
    expect(mergeHabit(undone, done)).toBe(undone);
  });
});

describe('habit merge edge cases', () => {
  const day = '2026-12-21';

  it('lets an undo win even when the other clock runs ahead', () => {
    const done = edit(habit('walk'), { completedDates: [day] }, 9_000_000);
    const undone = edit(done, { completedDates: [] }, 1000);
    expect(mergeHabit(done, undone).completedDates).toEqual([]);
    expect(mergeHabit(undone, done).completedDates).toEqual([]);
  });

  it('never leaves a day both done and skipped', () => {
    const done = edit(habit('walk'), { completedDates: [day] }, 1000);
    const skipped = edit(habit('walk'), { dayOutcomes: { [day]: 'skipped' } }, 2000);
    for (const merged of [mergeHabit(done, skipped), mergeHabit(skipped, done)]) {
      expect([merged.completedDates, merged.dayOutcomes]).toEqual([[], { [day]: 'skipped' }]);
      expect(mergeHabit(merged, done)).toBe(merged);
    }
  });

  it('caps day overrides like the sanitizer, so the write-back settles', () => {
    const overrides = (from: number, count: number) => Object.fromEntries(
      Array.from({ length: count }, (_, i) => [`2026-12-${String(from + i).padStart(2, '0')}`, { startMin: 60 }]));
    const theirs = habit('walk', { dailyOverrides: overrides(1, 14) });
    const merged = mergeHabit(habit('walk', { dailyOverrides: overrides(15, 1) }), theirs);
    const received = sanitizeDynamicHabit(merged);
    expect(hasUnseenHabit(mergeHabit(received, theirs), received)).toBe(false);
  });
});

describe('day rollover', () => {
  const task = migrateDayTask({ id: 't1', title: 'call', scheduledDate: '2026-12-21', updatedAtMs: 1000 }, 't1');

  it('does not out-date a completion made on another device', () => {
    const rolled = applyRollover([task], '2026-12-22');
    expect(rolled[0]).toMatchObject({ scheduledDate: '2026-12-22', rolledOver: true, updatedAtMs: 1000 });
    const done = stampTask(task, { ...task, completed: true }, 2000);
    const { nextAll } = mergeFirestoreSnapshot(rolled, [{ id: 't1', data: toDoc(done) }], 3000);
    expect(nextAll[0].completed).toBe(true);
    // A tied snapshot returns the old date; every commit rolls it again before it lands.
    const tied = mergeFirestoreSnapshot(rolled, [{ id: 't1', data: toDoc(task) }], 3000).nextAll;
    expect(applyRollover(tied, '2026-12-22')[0].scheduledDate).toBe('2026-12-22');
    expect(applyRollover(nextAll, '2026-12-23')).toBe(nextAll);
  });
});
