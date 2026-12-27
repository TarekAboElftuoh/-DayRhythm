import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Minimal hook runner: one component, effects run once per mount. */
const host = vi.hoisted(() => ({ slots: [] as unknown[], slot: 0, cleanup: undefined as void | (() => void), ran: false }));
vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (init: unknown) => {
    const i = host.slot++;
    if (!(i in host.slots)) host.slots[i] = init;
    return [host.slots[i], (next: unknown) => { host.slots[i] = next; }];
  },
  useRef: (init: unknown) => {
    const i = host.slot++;
    host.slots[i] ??= { current: init };
    return host.slots[i];
  },
  useEffect: (fn: () => void | (() => void)) => {
    if (host.ran) return;
    host.ran = true;
    host.cleanup = fn();
  },
}));

import { useDeferredSheet } from './useDeferredSheet';

const render = (load: () => Promise<unknown>, isOpen: boolean) => {
  host.slot = 0;
  return useDeferredSheet(load, isOpen);
};
let idle: (() => void) | undefined;
const cancelIdle = vi.fn(() => { idle = undefined; });

beforeEach(() => {
  Object.assign(host, { slots: [], slot: 0, cleanup: undefined, ran: false });
  idle = undefined;
  cancelIdle.mockClear();
  vi.stubGlobal('window', {
    requestIdleCallback: (task: () => void) => { idle = task; return 7; },
    cancelIdleCallback: cancelIdle,
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('useDeferredSheet', () => {
  it('loads nothing before idle, then mounts the closed sheet once its code is ready', async () => {
    const load = vi.fn(() => Promise.resolve());
    expect(render(load, false)).toBe(false);
    expect(load).not.toHaveBeenCalled();
    idle?.();
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(1);
    expect(render(load, false)).toBe(true);
  });

  it('mounts at once when opened before idle, and stays mounted after closing', () => {
    const load = vi.fn(() => Promise.resolve());
    expect(render(load, true)).toBe(true);
    expect(render(load, false)).toBe(true);
  });

  it('ignores a failed preload but still mounts on open', async () => {
    const load = vi.fn(() => Promise.reject(new Error('offline')));
    render(load, false);
    idle?.();
    await Promise.resolve();
    expect(render(load, false)).toBe(false);
    expect(render(load, true)).toBe(true);
  });

  it('cancels the pending preload on unmount', () => {
    const load = vi.fn(() => Promise.resolve());
    render(load, false);
    host.cleanup?.();
    expect(cancelIdle).toHaveBeenCalledWith(7);
    expect(idle).toBeUndefined();
  });

  it('falls back to a timer without requestIdleCallback', () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { setTimeout, clearTimeout });
    const load = vi.fn(() => Promise.resolve());
    render(load, false);
    vi.advanceTimersByTime(1_000);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
