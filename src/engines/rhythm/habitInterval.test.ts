import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { sanitizeDynamicHabit } from '../../firebase/habitSanitizers';
import { isHabitCadenceDue } from './habitSchedule';

const habit = (extra: Partial<DynamicHabit>) =>
  ({ id: 'h', title: 'a', status: 'active', anchor: 'after-wake', durationMin: 10, completedDates: [], cadence: 'monthly', ...extra }) as DynamicHabit;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const due = (h: DynamicHabit, iso: string) => isHabitCadenceDue(h, iso, null);

describe('every N days', () => {
  it.each([30, 40, 60])('is due every %i days from its start, across month ends', (n) => {
    const h = habit({ intervalDays: n, intervalStartIso: '2026-01-31', dayOfMonth: 31 });
    expect(due(h, '2026-01-31')).toBe(true);
    expect(due(h, addDays('2026-01-31', n))).toBe(true);
    expect(due(h, addDays('2026-01-31', n * 3))).toBe(true);
    expect(due(h, addDays('2026-01-31', n - 1))).toBe(false);
  });

  it('leaves older monthly habits on their day of the month', () => {
    const h = habit({ dayOfMonth: 31 });
    expect(due(h, '2026-02-28')).toBe(true);
    expect(due(h, '2026-03-30')).toBe(false);
  });

  it('survives the cloud sanitizer and drops a half-written pair', () => {
    const kept = sanitizeDynamicHabit({ ...habit({ intervalDays: 40, intervalStartIso: '2026-02-01', dayOfMonth: 1 }) });
    expect([kept.cadence, kept.intervalDays, kept.intervalStartIso]).toEqual(['monthly', 40, '2026-02-01']);
    const half = sanitizeDynamicHabit({ ...habit({ intervalDays: 40, dayOfMonth: 1 }) });
    expect(half.intervalDays).toBeUndefined();
  });
});
