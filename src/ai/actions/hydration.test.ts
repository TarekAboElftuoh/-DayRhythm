import { describe, expect, it, vi } from 'vitest';
import { executeHydrationActions, sanitizeHydrationAction, type HydrationDeps } from './hydration';

function setup(slots = [true, false, false]) {
  const history = [{ dateKey: '2026-12-22', labelAr: '', cupsLogged: 1, targetCups: 3, slots }];
  const deps = {
    history: () => history,
    todayIso: () => '2026-12-22',
    logCup: vi.fn(() => { history[0].slots[history[0].slots.indexOf(false)] = true; return true; }),
    toggleSlot: vi.fn((i: number) => { history[0].slots[i] = !history[0].slots[i]; }),
    newOpId: vi.fn(() => `op${Math.random()}`),
  } satisfies HydrationDeps;
  return deps;
}

describe('hydration actions', () => {
  it('logs one fresh op id per cup and undoes the last filled slot', () => {
    const deps = setup();
    executeHydrationActions([{ operation: 'add_cups', cups: 2 }, { operation: 'undo_last' }], deps);
    expect(deps.newOpId).toHaveBeenCalledTimes(2);
    expect(deps.toggleSlot).toHaveBeenCalledExactlyOnceWith(2);
  });
  it('set_slot toggles only when the state differs', () => {
    const deps = setup();
    executeHydrationActions([{ operation: 'set_slot', slotIndex: 0, done: true }], deps);
    expect(deps.toggleSlot).not.toHaveBeenCalled();
  });
  it('writes nothing when any item is bad', () => {
    const deps = setup();
    for (const bad of [{ operation: 'add_cups', cups: 9 }, { operation: 'add_cups', cups: 1, dateIso: '2020-01-01' }, { operation: 'set_slot', slotIndex: 9, done: true }]) {
      expect(() => executeHydrationActions([{ operation: 'add_cups', cups: 1 }, bad], deps)).toThrow();
    }
    expect(deps.logCup).not.toHaveBeenCalled();
    expect(sanitizeHydrationAction({ operation: 'drink' })).toBeNull();
  });
});
