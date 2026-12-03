import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyEntityDelta, removeById, upsertById, type EntityDeltaCtx } from './applyEntityDelta';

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

beforeEach(() => {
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

  it('settings route through applySetting; task/calendar signals through onWorkspaceSignal', () => {
    const ctx = makeCtx();
    applyEntityDelta('setting:surfaceTheme', { value: 'amoled' }, false, ctx);
    expect(ctx.applySetting).toHaveBeenCalledWith({ surfaceTheme: 'amoled' });
    applyEntityDelta('task:sync_signal', { clientId: 'x' }, false, ctx);
    expect(ctx.onWorkspaceSignal).toHaveBeenCalledWith({ scope: 'tasks', clientId: 'x' });
    applyEntityDelta('setting:calendar_sync_signal', { clientId: 'x' }, false, ctx);
    expect(ctx.onWorkspaceSignal).toHaveBeenLastCalledWith({ scope: 'calendar', clientId: 'x' });
  });
});
