import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEntityDelta, type EntityDeltaCtx } from '../../../app/applyEntityDelta';
import { getDateIsoInTimeZone } from '../../../engines/prayerEngine';
import { addDaysIso } from '../../../engines/schedule/travelPause';

const mem = new Map<string, string>();
beforeEach(() => {
  mem.clear();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const today = getDateIsoInTimeZone('Africa/Cairo');
const week = (last: string) => Array.from({ length: 7 }, (_, i) => ({
  dateKey: addDaysIso(last, i - 6), labelAr: 'd', cupsLogged: 0, targetCups: 8, slots: Array(8).fill(false),
}));

function setup(over: Record<string, unknown> = {}) {
  const ref = <T,>(current: T) => ({ current });
  const ctx = new Proxy({
    habitsRef: ref([]), medicationsRef: ref([]), memoriesRef: ref([]), hydrationHistoryRef: ref(week(today)),
    completedOverridesRef: ref({}), pomodoroRef: ref({}), travelStateRef: ref({ active: false, updatedAt: 100 }),
    localWriteLockUntilRef: ref(0), lastSpircFullStateRef: ref({}), lastServerFieldsRef: ref({}),
    activeTimeZone: 'Africa/Cairo', HABITS_STORAGE_KEY: 'h', MEMORIES_STORAGE_KEY: 'mm', TRAVEL_STATE_STORAGE_KEY: 't',
    ...over,
  } as Record<string, unknown>, {
    get: (t, k: string) => (k in t ? t[k] : () => {}),
  }) as unknown as EntityDeltaCtx;
  return ctx;
}
const t = Date.now();

describe('delta conflicts: delete against edit', () => {
  it.each([
    ['habit', 'habitsRef', { title: 'Walk' }],
    ['med', 'medicationsRef', { name: 'Med', time24: '08:00' }],
    ['memory', 'memoriesRef', { ruleText: 'r' }],
  ] as const)('%s: an older edit cannot revive a newer delete, a newer one can', (kind, list, payload) => {
    const ctx = setup();
    const size = () => (ctx[list].current as unknown[]).length;
    applyEntityDelta(`${kind}:x`, { ...payload }, false, ctx, t);
    applyEntityDelta(`${kind}:x`, {}, true, ctx, t + 10);
    expect(size()).toBe(0);
    applyEntityDelta(`${kind}:x`, { ...payload }, false, ctx, t + 5);
    expect(size()).toBe(0);
    applyEntityDelta(`${kind}:x`, { ...payload }, false, ctx, t + 20);
    expect(size()).toBe(1);
  });
});

describe('water deltas', () => {
  const cups = { cupsLogged: 2, slotOpIds: ['a', 'b'], hydrationUpdatedAtMs: t };

  it('keeps the higher count when an older frame arrives last', () => {
    const ctx = setup();
    applyEntityDelta(`water:${today}`, cups, false, ctx, t);
    applyEntityDelta(`water:${today}`, { cupsLogged: 1, slotOpIds: ['a'], hydrationUpdatedAtMs: t - 5 }, false, ctx, t - 5);
    expect(ctx.hydrationHistoryRef.current.at(-1)?.cupsLogged).toBe(2);
  });

  it('a cup for today reaches a window that still ends yesterday', () => {
    const ctx = setup({ hydrationHistoryRef: { current: week(addDaysIso(today, -1)) } });
    applyEntityDelta(`water:${today}`, cups, false, ctx, t);
    const days = ctx.hydrationHistoryRef.current;
    expect(days).toHaveLength(7);
    expect(days.at(-1)).toMatchObject({ dateKey: today, cupsLogged: 2 });
  });

  it('a date far outside the window is ignored', () => {
    const ctx = setup();
    const before = ctx.hydrationHistoryRef.current;
    applyEntityDelta(`water:${addDaysIso(today, 30)}`, cups, false, ctx, t);
    expect(ctx.hydrationHistoryRef.current).toBe(before);
  });
});

describe('travel deltas', () => {
  const trip = (updatedAt: number) => ({ active: true, updatedAt });

  it('a newer trip applies', () => {
    const ctx = setup();
    applyEntityDelta('travel', trip(200), false, ctx, t);
    expect(ctx.travelStateRef.current.active).toBe(true);
  });

  it('an older trip never replaces a newer local one', () => {
    const ctx = setup();
    applyEntityDelta('travel', trip(50), false, ctx, t);
    expect(ctx.travelStateRef.current.active).toBe(false);
  });
});
