import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../types/dayrhythm';
import { computeEventRange } from '../../server/config/time';
import { advanceReopenedKeys, type ReopenedKeys } from '../components/dashboard/reopenedKeys';
import { overridesAfterSave } from '../engines/rhythm/habitMovePatch';
import { computeDailyRhythmPlan, DEFAULT_LIFE_PROFILE, mapMinutesToHabitAnchor, resolveHabitsForDay } from '../engines/lifeRhythmEngine';
import { applyHabitActions } from './applyHabitActions';
import { applyOfflineActionsToBlocks } from './applyOfflineActionsHelper';

const TODAY = '2026-11-29';
const habit: DynamicHabit = { id: 'h', title: 'قراءة', status: 'active', anchor: 'after-dhuhr', durationMin: 15, completedDates: [] };
const plan = computeDailyRhythmPlan(DEFAULT_LIFE_PROFILE, [], { todayWeekday: 0, tomorrowWeekday: 1, fastingOverride: 'normal' });

describe('new item defaults', () => {
  it('gives a new habit 10 minutes', () => {
    for (const operation of ['add', 'activate'] as const) {
      expect(applyHabitActions([], [{ operation, title: 'مشي' }], TODAY).next[0].durationMin).toBe(10);
    }
  });

  it('gives an event without a duration 5 minutes, offline and on the server', () => {
    expect(applyOfflineActionsToBlocks([], [{ operation: 'create', title: 'مكالمة', startTime24: '10:00' } as never])[0].durationMin).toBe(5);
    const range = computeEventRange('Africa/Cairo', TODAY, '10:00');
    expect(Date.parse(range.endDateTime) - Date.parse(range.startDateTime)).toBe(5 * 60_000);
  });
});

describe('restored items', () => {
  const step = (keys: ReopenedKeys, finished: boolean) => advanceReopenedKeys(keys, [{ key: 'a', finished }]);

  it('stays open after restore, then leaves once finished again', () => {
    let keys: ReopenedKeys = { a: 'pending' };
    expect(step(keys, true)).toBe(keys); // the reopen has not landed yet
    keys = step(keys, false);
    expect(keys).toEqual({ a: 'open' });
    expect(step(keys, false)).toBe(keys);
    expect(step(keys, true)).toEqual({});
  });

  it('keeps the key of an item that is not on screen', () => {
    const keys: ReopenedKeys = { gone: 'open' };
    expect(step(keys, true)).toBe(keys);
  });
});

describe('habit time sync', () => {
  const override = { startMin: 660, durationMin: 15 };
  const dragged: DynamicHabit = { ...habit, dailyOverrides: { [TODAY]: override, '2026-11-28': override } };
  const form = { anchor: habit.anchor, cadence: 'daily', fixedTime24: undefined, magnet: undefined };

  it("clears today's drag when the form saves a new time", () => {
    expect(overridesAfterSave(dragged, { ...form, fixedTime24: '09:00' }, TODAY)).toEqual({ '2026-11-28': override });
    expect(overridesAfterSave(dragged, { ...form, anchor: 'after-asr' }, TODAY)).toEqual({ '2026-11-28': override });
  });

  it('keeps the drag when the time is unchanged or the save is not from the form', () => {
    expect(overridesAfterSave(dragged, form, TODAY)).toBe(dragged.dailyOverrides);
    expect(overridesAfterSave(dragged, { anchor: 'after-asr' }, TODAY)).toBe(dragged.dailyOverrides);
  });

  it('drops the old fixed time when the assistant changes the period', () => {
    const pinned: DynamicHabit = { ...habit, fixedTime24: '13:00' };
    const run = (anchor: DynamicHabit['anchor']) =>
      applyHabitActions([pinned], [{ operation: 'update', title: 'قراءة', anchor }], TODAY).next[0].fixedTime24;
    expect(run('after-dhuhr')).toBe('13:00');
    expect(run('after-asr')).toBeUndefined();
  });

  it('keeps a dragged time in the list even on busy time', () => {
    const [res] = resolveHabitsForDay({
      habits: [dragged], prayers: [], plan, todayIso: TODAY, weekday: 0,
      occupiedBlocks: [{ id: 'busy', categoryAr: 'موعد', startMin: 600, durationMin: 120 } as never],
    });
    expect(res.slot).toMatchObject({ startMin: 660, endMin: 675 });
  });

  it('files a pre-dawn time under last night', () => {
    const suhoorWake = { ...plan, dayStartMin: 4 * 60 };
    expect(mapMinutesToHabitAnchor(30, [], suhoorWake)).toBe('after-isha');
    expect(mapMinutesToHabitAnchor(4 * 60 + 15, [], suhoorWake)).toBe('after-fajr');
  });
});
