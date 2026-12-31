/** 30-day consistency: only days the habit really asked for may count against it. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { applyHabitActions } from '../../../app/applyHabitActions';
import { archiveReplacedPause } from '../../../app/archiveHabitPause';
import { habitConsistency, recordHabitCompletion } from '../../rhythm/habitPause';
import { habitExcusedOn } from '../../rhythm/habitExcusedDays';
import { habitAgeMs } from '../../rhythm/habitAge';
import { overridesAfterSave } from '../../rhythm/habitMovePatch';
import { isHabitTimingChanged } from '../../rhythm/habitYearCheck';
import { isHabitCadenceDue } from '../../rhythm/habitSchedule';
import { daysForCadence } from '../../rhythm/dayToggle';
import { addDaysIso } from '../../hydration/hydrationDays';
import { addDeletedHabitIds, reissueDeletedHabitIds } from '../../../utils/deletedHabits';
import type { DynamicHabit } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { TZ } from '../simulation/fixtures.test-helpers';

const idAt = (iso: string) => `hab_${Date.parse(`${iso}T10:00:00Z`).toString(36)}_abcd`;
const habit = (patch: Partial<DynamicHabit> = {}): DynamicHabit =>
  sanitizeDynamicHabit({ id: 'hab_old', title: 'h', status: 'active', anchor: 'duha', durationMin: 10, cadence: 'daily', completedDates: [], ...patch });
const env = { timeZone: TZ, profile: { ...DEFAULT_LIFE_PROFILE, currentTimeZone: TZ } };
const stats = (h: DynamicHabit, today: string, e = env) => {
  const { completedDays, dueDays } = habitConsistency(h, today, null, habitExcusedOn(h, e));
  return `${completedDays}/${dueDays}`;
};

beforeEach(() => {
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => mem.set(k, v) });
});

describe('30-day consistency', () => {
  it('a new daily habit done on day one is 1/1, then honest day by day', () => {
    let h = habit({ id: idAt('2026-06-10') });
    for (let i = 0; i < 40; i++) {
      const day = addDaysIso('2026-06-10', i);
      if (i % 4 !== 3) h = recordHabitCompletion(h, day, day, true);
      const span = Math.min(30, i + 1);
      const { dueDays } = habitConsistency(h, day, null, habitExcusedOn(h, env));
      expect(dueDays, day).toBe(i % 4 === 3 ? span - 1 : span);
    }
  });

  it('a weekly habit added today has no due day yet, unless today is its day', () => {
    const h = habit({ id: idAt('2026-06-10'), cadence: 'weekly', daysOfWeek: [5] });
    expect(stats(h, '2026-06-10')).toBe('0/0');
  });

  it('a habit that skips fasts is neutral through Ramadan', () => {
    const h = habit({ skipOnFasting: true });
    expect(stats(h, '2027-03-09')).toBe('0/0');
    expect(stats(habit(), '2027-03-09')).toBe('0/29');
  });

  it('earlier recorded days still count', () => {
    const h = habit({ id: idAt('2026-06-10'), completedDates: ['2026-06-08', '2026-06-10'] });
    expect(stats(h, '2026-06-10')).toBe('2/2');
  });

  it('a pause ended or replaced by the assistant leaves its past days neutral', () => {
    const pause = { kind: 'travel' as const, startDate: '2026-06-10', endDate: '2026-06-30' };
    const done = Array.from({ length: 19 }, (_, i) => addDaysIso('2026-05-22', i));
    const h = habit({ completedDates: done.filter((d) => d < '2026-06-10') });
    const [ended] = archiveReplacedPause([h], '2026-06-20', pause, null);
    const { dueDays } = habitConsistency(ended, '2026-06-20', null);
    expect(Object.values(ended.dayOutcomes ?? {}).filter((o) => o === 'skipped')).toHaveLength(10);
    expect(dueDays).toBe(habitConsistency(h, '2026-06-20', pause).dueDays);
    expect(archiveReplacedPause([h], '2026-06-20', pause, { ...pause })[0]).toBe(h);
    expect(archiveReplacedPause([h], '2026-06-20', null, pause)[0]).toBe(h);
  });
});

describe('habit edits keep what was asked for', () => {
  const run = (old: DynamicHabit, act: object) => applyHabitActions([old],
    [{ operation: 'update', habitId: old.id, title: old.title, ...act } as never], '2026-06-10').next[0];
  const dueDays = (h: DynamicHabit) => Array.from({ length: 14 }, (_, i) => addDaysIso('2026-06-07', i))
    .filter((d) => isHabitCadenceDue(h, d, null)).map((d) => new Date(`${d}T00:00:00Z`).getUTCDay());

  it('assistant weekdays apply to a daily or an every-N-days habit', () => {
    expect(dueDays(run(habit(), { daysOfWeek: [1, 4] }))).toEqual([1, 4, 1, 4]);
    expect(dueDays(run(habit({ cadence: 'monthly', intervalDays: 10, intervalStartIso: '2026-06-01' }), { daysOfWeek: [5] }))).toEqual([5, 5]);
    expect(dueDays(run(habit({ cadence: 'weekly', daysOfWeek: [2] }), { daysOfWeek: [] }))).toHaveLength(14);
    const biweekly = habit({ cadence: 'biweekly', biweeklyStartIso: '2026-06-07', daysOfWeek: [2] });
    expect(run(biweekly, { daysOfWeek: [3] })).toMatchObject({ cadence: 'biweekly', daysOfWeek: [3] });
    expect(run(habit(), { daysOfWeek: [1], cadence: 'biweekly' }).cadence).toBe('biweekly');
  });

  it('choosing weekly lights today, and never overwrites chosen days', () => {
    expect(daysForCadence('weekly', [], '2026-06-10')).toEqual([3]);
    expect(daysForCadence('weekly', [1], '2026-06-10')).toEqual([1]);
    expect(daysForCadence('biweekly', [], '2026-06-10')).toEqual([]);
  });

  it('undoing a delete keeps the age; an id without a date never looks new', () => {
    const old = [habit({ id: idAt('2026-01-05') }), habit({ id: 'hab_seed' })];
    addDeletedHabitIds(old.map((h) => h.id));
    const back = reissueDeletedHabitIds(old);
    expect(back.map(habitAgeMs)).toEqual(old.map(habitAgeMs));
    expect(back.every((h, i) => h.id !== old[i].id)).toBe(true);
    expect(sanitizeDynamicHabit(back[1]).id).toBe(back[1].id);
  });

  it('a changed range end is a timing change', () => {
    const magnet = { period: 'maghrib', edge: 'after', untilPeriod: 'sleep' } as const;
    expect(isHabitTimingChanged(habit({ magnet }), habit({ magnet: { ...magnet, untilPeriod: 'isha' } }))).toBe(true);
    expect(isHabitTimingChanged(habit({ magnet }), habit({ magnet, title: 'x' }))).toBe(false);
  });

  it('a new length saved in the form replaces today’s resize and keeps today’s place', () => {
    const today = '2026-06-10';
    const moved = habit({ dailyOverrides: { [today]: { startMin: 600, durationMin: 45 } } });
    const form = { anchor: moved.anchor, cadence: 'daily', durationMin: 20 };
    expect(overridesAfterSave(moved, form, today)?.[today]).toEqual({ startMin: 600 });
    const linked = habit({ magnet: { period: 'asr', edge: 'before' }, dailyOverrides: { [today]: { startMin: 600, durationMin: 45, keepLink: true } } });
    expect(overridesAfterSave(linked, { ...form, anchor: linked.anchor, magnet: linked.magnet }, today)?.[today]).toBeUndefined();
    expect(overridesAfterSave(moved, { ...form, durationMin: 10 }, today)).toBe(moved.dailyOverrides);
  });
});
