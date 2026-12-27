import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEntityDelta, removeById, upsertById, type EntityDeltaCtx } from './applyEntityDelta';
import { resetEntityUpsertClock } from '../utils/entityTombstones';
import type { FocusSession } from '../types/dayrhythm';

const ref = <T,>(current: T) => ({ current });

function makeCtx(over: Partial<Record<string, unknown>> = {}) {
  const ctx = {
    habitsRef: ref<unknown[]>([]),
    medicationsRef: ref<unknown[]>([]),
    memoriesRef: ref<unknown[]>([]),
    hydrationHistoryRef: ref<unknown[]>([]),
    completedOverridesRef: ref<Record<string, boolean>>({}),
    pomodoroRef: ref({ phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500, isRunning: false, completedCycles: 0 }),
    travelStateRef: ref<Record<string, unknown>>({ active: false, updatedAt: 1 }),
    localWriteLockUntilRef: ref(0),
    lastSpircFullStateRef: ref<Record<string, unknown>>({}),
    lastServerFieldsRef: ref<Record<string, string>>({}),
    setHabits: vi.fn(),
    setMedications: vi.fn(),
    setMemories: vi.fn(),
    setHydrationHistory: vi.fn(),
    setCompletedOverrides: vi.fn(),
    setTravelState: vi.fn(),
    setPomodoro: vi.fn(),
    HABITS_STORAGE_KEY: 'h',
    MEMORIES_STORAGE_KEY: 'm',
    TRAVEL_STATE_STORAGE_KEY: 't',
    applySetting: vi.fn(),
    onWorkspaceSignal: vi.fn(),
    ...over,
  };
  return ctx as typeof ctx & EntityDeltaCtx;
}

afterEach(() => { vi.useRealTimers(); });

beforeEach(() => {
  // Fixture timestamps are tiny: keep the clock near them so tombstones do not expire.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(1_000);
  resetEntityUpsertClock();
  const mem = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
  });
});

describe('upsertById / removeById', () => {
  it('replaces in place, appends when missing, never mutates', () => {
    const base = [{ id: 'a', v: 1 }, { id: 'b', v: 1 }];
    const up = upsertById(base, { id: 'a', v: 2 }, (x) => x.id);
    expect(up).toEqual([{ id: 'a', v: 2 }, { id: 'b', v: 1 }]);
    expect(base[0].v).toBe(1);
    expect(upsertById(base, { id: 'c', v: 1 }, (x) => x.id)).toHaveLength(3);
    expect(removeById(base, 'a', (x) => x.id)).toEqual([{ id: 'b', v: 1 }]);
  });
});

describe('applyEntityDelta', () => {
  it('ignores legacy ids', () => {
    expect(applyEntityDelta('state_v3', {}, false, makeCtx())).toBe(false);
  });

  it('habit upsert then delete patches one entity and mirrors into full-state refs', () => {
    const ctx = makeCtx();
    ctx.habitsRef.current = [{ id: 'keep', title: 'k', status: 'active', anchor: 'any-free-slot', durationMin: 10, completedDates: [] }];
    expect(applyEntityDelta('habit:h1', { id: 'h1', title: 'Read', status: 'active', anchor: 'any-free-slot', durationMin: 20, completedDates: [] }, false, ctx)).toBe(true);
    const list = ctx.habitsRef.current as Array<{ id: string }>;
    expect(list.map((h) => h.id)).toEqual(['keep', 'h1']);
    expect(ctx.setHabits).toHaveBeenCalledWith(list);
    expect((ctx.lastSpircFullStateRef.current.habits as unknown[]).length).toBe(2);
    expect(ctx.lastServerFieldsRef.current.habits).toBe(JSON.stringify(list));

    applyEntityDelta('habit:h1', {}, true, ctx);
    expect((ctx.habitsRef.current as Array<{ id: string }>).map((h) => h.id)).toEqual(['keep']);
  });

  it('completion sets and clears a single block override', () => {
    const ctx = makeCtx();
    applyEntityDelta('completion:2026-01-02:blk:1', { done: true }, false, ctx);
    expect(ctx.completedOverridesRef.current).toEqual({ '2026-01-02:blk:1': true });
    applyEntityDelta('completion:2026-01-02:blk:1', {}, true, ctx);
    expect(ctx.completedOverridesRef.current).toEqual({});
    expect(ctx.setCompletedOverrides).toHaveBeenCalledTimes(2);
  });

  it('a running local pomodoro is authoritative; an idle one takes the remote', () => {
    const ctx = makeCtx();
    const remote = { phase: 'break', presetMinutes: 5, remainingSeconds: 300, totalSeconds: 300, isRunning: true, completedCycles: 2 };
    ctx.pomodoroRef.current = { ...ctx.pomodoroRef.current, isRunning: true };
    applyEntityDelta('timer:pomodoro', remote, false, ctx);
    expect(ctx.setPomodoro).not.toHaveBeenCalled();
    ctx.pomodoroRef.current = { ...ctx.pomodoroRef.current, isRunning: false };
    applyEntityDelta('timer:pomodoro', remote, false, ctx);
    expect(ctx.setPomodoro).toHaveBeenCalledWith(remote);
    expect(ctx.lastSpircFullStateRef.current.pomodoro).toEqual(remote);
  });

  it('accepts newer updates to the same focus session while the timer is running', () => {
    const ctx = makeCtx();
    const focusSession: FocusSession = {
      id: 'focus_1', block: { blockId: 'blk_1', dateKey: '2026-12-12' }, title: 'Write',
      plannedMinutes: 25, elapsedMinutes: 0, startedAtMs: 1_000, updatedAtMs: 1_000,
      endsAtMs: 1_501_000, phase: 'running',
    };
    const timer = { ...ctx.pomodoroRef.current, isRunning: true, focusSession };
    const paused = { ...timer, isRunning: false, focusSession: {
      ...focusSession, phase: 'paused', elapsedMinutes: 5, endsAtMs: null, updatedAtMs: 301_000,
    } };
    const setItem = vi.spyOn(localStorage, 'setItem');
    applyEntityDelta('timer:pomodoro', timer, false, ctx);
    applyEntityDelta('timer:pomodoro', paused, false, ctx);
    applyEntityDelta('timer:pomodoro', timer, false, ctx);
    expect(ctx.pomodoroRef.current).toEqual(paused);
    expect(ctx.setPomodoro).toHaveBeenCalledTimes(2);
    expect(ctx.lastSpircFullStateRef.current.pomodoro).toEqual(paused);
    expect(setItem).not.toHaveBeenCalled();
  });

  it('keeps dose safety and habit history on legacy deltas and accepts explicit clears', () => {
    const ctx = makeCtx();
    const day = '2026-12-12';
    const occurrenceKey = `med_m1_${day}_480`;
    const med = { id: 'm1', name: 'Med', time24: '08:00', remainingDoses: 5 };
    const safety = {
      doseLedger: { [occurrenceKey]: { dateKey: day, doseKey: '08:00', takenAtMs: 1_000_000 } },
      minimumDoseIntervalMinutes: 240,
      doseFollowUp: { occurrenceKey: `med_m1_${day}_720`, dueAtMs: 2_000_000 },
    };
    applyEntityDelta('med:m1', { ...med, ...safety }, false, ctx, 1);
    applyEntityDelta('med:m1', med, false, ctx, 2);
    expect(ctx.lastSpircFullStateRef.current.medications).toMatchObject([{ ...safety, remainingDoses: 5 }]);
    applyEntityDelta('med:m1', { ...med, doseFollowUp: null }, false, ctx, 3);
    expect(ctx.medicationsRef.current).toMatchObject([{ ...safety, doseFollowUp: null }]);

    const habit = { title: 'Read', anchor: 'any-free-slot', durationMin: 10 };
    const history = {
      dayOutcomes: { '2026-12-11': 'skipped', [day]: 'missed' },
      consistency30Day: { windowEndDate: day, completedDays: 20, dueDays: 25 },
    };
    applyEntityDelta('habit:h1', { ...habit, ...history }, false, ctx, 1);
    applyEntityDelta('habit:h1', habit, false, ctx, 2);
    expect(ctx.habitsRef.current).toMatchObject([history]);
    expect(ctx.lastSpircFullStateRef.current.habits).toMatchObject([history]);
  });

  it('travel respects the local write lock and older updatedAt', () => {
    const ctx = makeCtx();
    ctx.localWriteLockUntilRef.current = Date.now() + 60_000;
    applyEntityDelta('travel', { active: true, updatedAt: 99 }, false, ctx);
    expect(ctx.setTravelState).not.toHaveBeenCalled();
    ctx.localWriteLockUntilRef.current = 0;
    applyEntityDelta('travel', { active: true, updatedAt: 0 }, false, ctx);
    expect(ctx.setTravelState).not.toHaveBeenCalled(); // older than local updatedAt=1
    applyEntityDelta('travel', { active: true, updatedAt: 99 }, false, ctx);
    expect(ctx.setTravelState).toHaveBeenCalledTimes(1);
  });

  it('water merges only into a day present in the local window', () => {
    const ctx = makeCtx();
    ctx.hydrationHistoryRef.current = [
      { dateKey: '2026-01-02', labelAr: 'x', cupsLogged: 0, targetCups: 4, slots: [false, false, false, false], slotOpIds: ['', '', '', ''], removedOpIds: [], hydrationUpdatedAtMs: 1 },
    ];
    applyEntityDelta('water:2026-01-01', { cupsLogged: 3 }, false, ctx);
    expect(ctx.setHydrationHistory).not.toHaveBeenCalled();
    applyEntityDelta('water:2026-01-02', { cupsLogged: 2, targetCups: 4, slotOpIds: ['a', 'b', '', ''], removedOpIds: [], hydrationUpdatedAtMs: 5 }, false, ctx);
    expect(ctx.setHydrationHistory).toHaveBeenCalledTimes(1);
    const day = (ctx.hydrationHistoryRef.current as Array<{ cupsLogged: number }>)[0];
    expect(day.cupsLogged).toBe(2);
    expect(ctx.lastSpircFullStateRef.current.cupsLogged).toBe(2);
  });

  it('routes settings and calendar signals to their handlers and acknowledges retired task signals', () => {
    const ctx = makeCtx();
    applyEntityDelta('setting:surfaceTheme', { value: 'amoled' }, false, ctx);
    expect(ctx.applySetting).toHaveBeenCalledWith({ surfaceTheme: 'amoled' });
    applyEntityDelta('task:sync_signal', { clientId: 'x' }, false, ctx);
    expect(ctx.onWorkspaceSignal).not.toHaveBeenCalled();
    applyEntityDelta('setting:calendar_sync_signal', { clientId: 'x' }, false, ctx);
    expect(ctx.onWorkspaceSignal).toHaveBeenLastCalledWith({ scope: 'calendar', clientId: 'x' });
  });

  it('med tombstones block late/tied upserts, keep unknown deletes, allow newer undo, reject older deletes', () => {
    const ctx = makeCtx();
    // Delete with no local copy records tombstone at ts=100.
    expect(applyEntityDelta('med:m_gone', {}, true, ctx, 100)).toBe(true);
    // Older (90), tied (100), and untimestamped upserts are blocked.
    applyEntityDelta('med:m_gone', { id: 'm_gone', name: 'Vit D', time24: '08:00' }, false, ctx, 90);
    applyEntityDelta('med:m_gone', { id: 'm_gone', name: 'Vit D', time24: '08:00' }, false, ctx, 100);
    applyEntityDelta('med:m_gone', { id: 'm_gone', name: 'Vit D', time24: '08:00' }, false, ctx);
    expect(ctx.medicationsRef.current).toEqual([]);
    // Strictly newer undo (120) resurrects the med.
    applyEntityDelta('med:m_gone', { id: 'm_gone', name: 'Vit D', time24: '08:00' }, false, ctx, 120);
    expect((ctx.medicationsRef.current as Array<{ id: string }>).map((m) => m.id)).toEqual(['m_gone']);
    // Older delete (110) cannot beat newer edit (120).
    applyEntityDelta('med:m_gone', {}, true, ctx, 110);
    expect((ctx.medicationsRef.current as Array<{ id: string }>).map((m) => m.id)).toEqual(['m_gone']);
  });

  it('memory tombstones block late/tied upserts, keep unknown deletes, allow newer undo, reject older deletes', () => {
    const ctx = makeCtx();
    expect(applyEntityDelta('memory:mem_1', {}, true, ctx, 200)).toBe(true);
    applyEntityDelta('memory:mem_1', { id: 'mem_1', category: 'general', ruleText: 'Late', source: 'user' }, false, ctx, 150);
    applyEntityDelta('memory:mem_1', { id: 'mem_1', category: 'general', ruleText: 'Tie', source: 'user' }, false, ctx, 200);
    applyEntityDelta('memory:mem_1', { id: 'mem_1', category: 'general', ruleText: 'Legacy', source: 'user' }, false, ctx);
    expect(ctx.memoriesRef.current).toEqual([]);
    applyEntityDelta('memory:mem_1', { id: 'mem_1', category: 'general', ruleText: 'Restored', source: 'user' }, false, ctx, 250);
    expect((ctx.memoriesRef.current as Array<{ id: string; ruleText: string }>)).toMatchObject([{ id: 'mem_1', ruleText: 'Restored' }]);
    applyEntityDelta('memory:mem_1', {}, true, ctx, 240);
    expect((ctx.memoriesRef.current as Array<{ id: string }>).map((m) => m.id)).toEqual(['mem_1']);
  });
});
