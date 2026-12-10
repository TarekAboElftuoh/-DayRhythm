import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit } from '../../types/dayrhythm';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import { dragGap, GAP_PX_PER_MIN } from '../../components/habits/HabitGapStrip';
import { fitAtAnchor } from './anchorSpace';
import { resolvePinnedSlots, type ResolvePinnedInput } from './habitPriority';
import { ISO, linked, plan, prayers, profile } from './magnetFixtures.test-helpers';
import type { LockedInterval } from './timelineTypes';

const iv = (kind: LockedInterval['kind'], startMin: number, endMin: number): LockedInterval => ({ kind, startMin, endMin, reasonAr: kind });
const resolve = (habits: DynamicHabit[], patch: Partial<ResolvePinnedInput> = {}) =>
  resolvePinnedSlots({ habits, todayIso: ISO, weekday: 2, prayers, plan, profile, ...patch });

describe('anchor space', () => {
  it('a large gap never jumps over a prayer, on either side', () => {
    const hard = [iv('prayer', 1075, 1100)];
    expect(fitAtAnchor({ edgeMin: 1050, side: 'after', gapMin: 60, durationMin: 10, hard }).blocked?.kind).toBe('prayer');
    expect(fitAtAnchor({ edgeMin: 1130, side: 'before', gapMin: 60, durationMin: 10, hard }).blocked?.kind).toBe('prayer');
    expect(fitAtAnchor({ edgeMin: 1100, side: 'after', gapMin: 60, durationMin: 10, hard }).blocked).toBeNull();
  });

  it('a habit landing on a nap moves cleanly to after it', () => {
    const hard = [{ ...iv('nap', 760, 790), labelAr: 'القيلولة' }];
    expect(fitAtAnchor({ edgeMin: 740, side: 'after', gapMin: 25, durationMin: 15, hard })).toMatchObject({ startMin: 790, blocked: null, afterNapAr: 'بعد القيلولة' });
    // Before an anchor it only does so while still ending before the anchor.
    expect(fitAtAnchor({ edgeMin: 820, side: 'before', gapMin: 30, durationMin: 15, hard })).toMatchObject({ startMin: 790, endMin: 805, afterNapAr: 'بعد القيلولة' });
    expect(fitAtAnchor({ edgeMin: 795, side: 'before', gapMin: 0, durationMin: 15, hard })).toMatchObject({ startMin: 790, endMin: 795, blocked: null });
  });

  it('may jump a nap with the gap', () => {
    expect(fitAtAnchor({ edgeMin: 740, side: 'after', gapMin: 60, durationMin: 10, hard: [iv('nap', 750, 780)] })).toMatchObject({ startMin: 800, blocked: null });
  });

  it('wake takes "after" only and sleep "before" only', () => {
    const slots = resolve([linked('w', 'wake', 'after', { durationMin: 10 }), linked('s', 'sleep', 'before', { durationMin: 10 })], {
      plan: { ...plan, dayStartMin: 220 } as DailyRhythmPlan,
    });
    expect(slots.get('w')).toMatchObject({ startMin: 220, endMin: 230, blocked: null });
    expect(slots.get('s')).toMatchObject({ startMin: 1370, endMin: 1380, blocked: null });
    const raw = (period: 'wake' | 'sleep', edge: 'before' | 'after') => sanitizeDynamicHabit(linked('x', period, edge)).magnet;
    expect(raw('wake', 'after')).toBeDefined();
    expect(raw('wake', 'before')).toBeUndefined();
    expect(raw('sleep', 'after')).toBeUndefined();
  });
});

describe('priority', () => {
  const fixed = (id: string, fixedTime24: string): DynamicHabit => ({
    id, title: id, status: 'active', anchor: 'duha', durationMin: 15, completedDates: [], fixedTime24,
  });

  it('moved beats fixed, fixed beats linked; the loser is unplaced with the winner named', () => {
    const moved = { ...fixed('m', '09:00'), dailyOverrides: { [ISO]: { startMin: 740 } } };
    const exclusive = { ...fixed('f', '12:20'), lockMerge: true };
    const a = resolve([linked('l', 'dhuhr', 'after'), exclusive, moved]);
    expect(a.get('m')?.blocked).toBeNull();
    expect(a.get('f')?.blocked).toMatchObject({ kind: 'habit', reasonAr: expect.stringContaining('m') });
    const b = resolve([linked('l', 'dhuhr', 'after'), exclusive]);
    expect(b.get('f')?.blocked).toBeNull();
    expect(b.get('l')?.blocked?.kind).toBe('habit');
  });

  it('a tie goes to the older habit, whatever the saved order', () => {
    const id = (ms: number) => `hab_${ms.toString(36)}_aaaa`;
    const young = { ...fixed(id(1_790_000_000_000), '10:00'), lockMerge: true };
    const old = fixed(id(1_700_000_000_000), '10:00');
    const slots = resolve([young, old]);
    expect(slots.get(old.id)?.blocked).toBeNull();
    expect(slots.get(young.id)?.blocked?.kind).toBe('habit');
  });
});

describe('gap strip drag', () => {
  const px = (min: number) => min * GAP_PX_PER_MIN;
  const both = ['before', 'after'] as const;

  it('grows by one minute dragging away, within 0–60', () => {
    expect(dragGap({ edge: 'before', gap: 10 }, px(1), both)).toEqual({ edge: 'before', gap: 11 });
    expect(dragGap({ edge: 'after', gap: 10 }, px(-1), both)).toEqual({ edge: 'after', gap: 11 });
    expect(dragGap({ edge: 'after', gap: 10 }, px(-200), both)).toEqual({ edge: 'after', gap: 60 });
  });

  it('flips side across the anchor unless that side is disabled', () => {
    expect(dragGap({ edge: 'before', gap: 5 }, px(-20), both)).toEqual({ edge: 'after', gap: 15 });
    expect(dragGap({ edge: 'before', gap: 5 }, px(-20), ['before'])).toEqual({ edge: 'before', gap: 0 });
  });
});
