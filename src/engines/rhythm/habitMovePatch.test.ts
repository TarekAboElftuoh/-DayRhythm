import { describe, it, expect } from 'vitest';
import { buildHabitMovePatch, snapTo5 } from './habitMovePatch';
import { resolvePinnedSlots } from './habitPriority';
import { resolveHabitAlarmMin } from './habitSchedule';
import { ISO, plan, prayers, profile } from './magnetFixtures.test-helpers';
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

  it('no-op today resize on linked habit does not write dailyOverrides[todayIso]', () => {
    const linked: DynamicHabit = {
      ...base,
      anchor: 'after-fajr',
      durationMin: 20,
      magnet: { period: 'fajr', edge: 'after' },
    };
    const p = buildHabitMovePatch(linked, 'today', { startMin: 310, durationMin: 20, suggestedAnchor: 'after-fajr', mode: 'resize' }, ISO, 99);
    expect(p.dailyOverrides?.[ISO]).toBeUndefined();
    expect('magnet' in p).toBe(false);
  });

  it('today resize keeps live link and follows shifted Fajr in slots and alarm time', () => {
    const linked: DynamicHabit = {
      ...base,
      id: 'fajr_h',
      anchor: 'after-fajr',
      durationMin: 15,
      magnet: { period: 'fajr', edge: 'after' },
    };
    const patch = buildHabitMovePatch(
      linked,
      'today',
      { startMin: 310, durationMin: 25, suggestedAnchor: 'after-fajr', mode: 'resize' },
      ISO,
      100
    );
    expect(patch.dailyOverrides?.[ISO]).toMatchObject({ keepLink: true, durationMin: 25 });
    const resized: DynamicHabit = { ...linked, ...patch };
    const shiftedPrayers = prayers.map((p) => (p.id === 'fajr' ? { ...p, adhanMinutes: p.adhanMinutes + 15 } : p));
    const slots = resolvePinnedSlots({ habits: [resized], todayIso: ISO, weekday: 2, prayers: shiftedPrayers, plan, profile });
    expect(slots.get('fajr_h')).toMatchObject({ tier: 'linked', startMin: 325, endMin: 350, blocked: null });
    expect(resolveHabitAlarmMin(resized, ISO, shiftedPrayers, plan, profile, undefined, slots)).toBe(325);
  });

  it('deliberate today move detaches today only and keeps magnet for other days', () => {
    const linked: DynamicHabit = {
      ...base,
      id: 'fajr_move',
      anchor: 'after-fajr',
      durationMin: 15,
      magnet: { period: 'fajr', edge: 'after' },
    };
    const patch = buildHabitMovePatch(
      linked,
      'today',
      { startMin: 420, durationMin: 15, suggestedAnchor: 'duha', mode: 'move' },
      ISO,
      200
    );
    expect(patch.dailyOverrides?.[ISO]?.keepLink).toBeUndefined();
    expect(patch.dailyOverrides?.[ISO]?.startMin).toBe(420);
    expect('magnet' in patch).toBe(false);
    const moved: DynamicHabit = { ...linked, ...patch };
    const slots = resolvePinnedSlots({ habits: [moved], todayIso: ISO, weekday: 2, prayers, plan, profile });
    expect(slots.get('fajr_move')).toMatchObject({ tier: 'moved', startMin: 420, endMin: 435 });
    expect(resolveHabitAlarmMin(moved, ISO, prayers, plan, profile, undefined, slots)).toBe(420);
  });

  it('permanent move detaches magnet and clears today override', () => {
    const linked: DynamicHabit = {
      ...base,
      anchor: 'after-fajr',
      durationMin: 15,
      magnet: { period: 'fajr', edge: 'after' },
      dailyOverrides: { [ISO]: { startMin: 310, durationMin: 25, keepLink: true, updatedAtMs: 1 } },
    };
    const patch = buildHabitMovePatch(
      linked,
      'permanent',
      { startMin: 450, durationMin: 20, suggestedAnchor: 'duha', mode: 'move' },
      ISO
    );
    expect(patch.magnet).toBeUndefined();
    expect(patch.fixedTime24).toBe('07:30');
    expect(patch.durationMin).toBe(20);
    expect(patch.dailyOverrides?.[ISO]).toBeUndefined();
  });
});
