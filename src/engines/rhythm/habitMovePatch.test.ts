import { describe, it, expect } from 'vitest';
import { buildHabitMovePatch, snapTo5 } from './habitMovePatch';
import type { DynamicHabit } from '../../types/dayrhythm';

const TODAY = '2026-12-02';
const base: DynamicHabit = {
  id: 'h1', title: 'قراءة', status: 'active', anchor: 'duha', durationMin: 30, completedDates: [],
};
const slot = (startMin: number) => ({ startMin, durationMin: 30, suggestedAnchor: 'after-asr' as const });

describe('buildHabitMovePatch', () => {
  it('rounds start to 5-minute steps', () => {
    expect(snapTo5(603)).toBe(605);
    expect(snapTo5(602)).toBe(600);
    expect(snapTo5(1439)).toBe(0);
  });

  it('today: writes the exact minute, keeps anchor and other dates', () => {
    const habit: DynamicHabit = {
      ...base,
      dailyOverrides: { '2026-12-01': { startMin: 480, durationMin: 30, updatedAtMs: 1 } },
    };
    const p = buildHabitMovePatch(habit, 'today', slot(603), TODAY, 42);
    expect(p.anchor).toBe('duha');
    expect(p.fixedTime24).toBeUndefined();
    expect(p.dailyOverrides?.[TODAY]?.startMin).toBe(603);
    expect(p.dailyOverrides?.['2026-12-01']?.startMin).toBe(480);
  });

  it('permanent on fixed-time habit updates fixedTime24 and clears today override', () => {
    const habit: DynamicHabit = {
      ...base,
      fixedTime24: '07:00',
      dailyOverrides: { [TODAY]: { startMin: 480, durationMin: 30, updatedAtMs: 1 } },
    };
    const p = buildHabitMovePatch(habit, 'permanent', slot(14 * 60 + 17), TODAY);
    expect(p.fixedTime24).toBe('14:17');
    expect(p.dailyOverrides?.[TODAY]).toBeUndefined();
  });

  it('permanent on anchored habit converts to fixedTime24 at the exact minute', () => {
    const p = buildHabitMovePatch(base, 'permanent', slot(9 * 60 + 5), TODAY);
    expect(p.fixedTime24).toBe('09:05');
    expect(p.anchor).toBe('after-asr');
  });

  it('permanent clears the magnet; today leaves it on the habit', () => {
    const linked: DynamicHabit = { ...base, magnet: { period: 'dhuhr', edge: 'after' } };
    const permanent = buildHabitMovePatch(linked, 'permanent', slot(600), TODAY);
    expect('magnet' in permanent && permanent.magnet === undefined).toBe(true);
    expect('magnet' in buildHabitMovePatch(linked, 'today', slot(600), TODAY)).toBe(false);
  });

  it('keeps late minutes and wraps past midnight', () => {
    expect(buildHabitMovePatch(base, 'permanent', slot(1438), TODAY).fixedTime24).toBe('23:58');
    expect(buildHabitMovePatch(base, 'permanent', slot(1442), TODAY).fixedTime24).toBe('00:02');
  });
});
