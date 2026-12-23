import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Minimal hook runner: state slots, and effects that re-run only when their deps change. */
const host = vi.hoisted(() => ({
  slots: [] as unknown[],
  effects: [] as Array<{ deps?: readonly unknown[]; cleanup?: () => void }>,
  slot: 0,
  effect: 0,
  pending: [] as Array<() => void>,
  dirty: false,
}));

vi.mock('react', async (orig) => ({
  ...(await orig<typeof import('react')>()),
  useState: (init: unknown) => {
    const i = host.slot++;
    if (!(i in host.slots)) host.slots[i] = typeof init === 'function' ? (init as () => unknown)() : init;
    return [host.slots[i], (next: unknown) => {
      const value = typeof next === 'function' ? (next as (prev: unknown) => unknown)(host.slots[i]) : next;
      if (Object.is(value, host.slots[i])) return;
      host.slots[i] = value;
      host.dirty = true;
    }];
  },
  useRef: (init: unknown) => {
    const i = host.slot++;
    if (!(i in host.slots)) host.slots[i] = { current: init };
    return host.slots[i];
  },
  useCallback: (fn: unknown) => {
    const i = host.slot++;
    host.slots[i] ??= fn;
    return host.slots[i];
  },
  useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
    const i = host.effect++;
    const prev = host.effects[i];
    if (prev?.deps && deps && deps.every((d, n) => Object.is(d, prev.deps?.[n]))) return;
    host.pending.push(() => {
      prev?.cleanup?.();
      host.effects[i] = { deps, cleanup: fn() || undefined };
    });
  },
}));

const probe = vi.hoisted(() => vi.fn());
let apiKey = '';
vi.mock('../../services/apiClient', () => ({ checkGeminiStatus: probe }));
vi.mock('../../services/geminiClient', () => ({
  getGeminiApiKey: () => apiKey, resetGeminiApiKey: () => '', setGeminiApiKey: () => ({ saved: '' }),
}));
vi.mock('../../ai/memory/accountScope', () => ({ getAiAccount: () => 'a', isAiAccount: () => true }));

import { useGeminiConnection } from './useGeminiConnection';

let isActive = true;
let doc: EventTarget & { visibilityState: string };
let win: EventTarget;

async function render(active = isActive) {
  isActive = active;
  do {
    host.dirty = false;
    host.slot = 0;
    host.effect = 0;
    useGeminiConnection(isActive);
    host.pending.splice(0).forEach((run) => run());
    await vi.advanceTimersByTimeAsync(0);
  } while (host.dirty);
}
/** Lets time pass, rendering whatever each step changed. */
async function pass(ms: number) {
  for (let left = ms; left > 0; left -= 1_000) {
    await vi.advanceTimersByTimeAsync(1_000);
    if (host.dirty) await render();
  }
}
async function setVisible(visible: boolean) {
  doc.visibilityState = visible ? 'visible' : 'hidden';
  doc.dispatchEvent(new Event('visibilitychange'));
  await render();
}
const answer = (status: string) => probe.mockImplementation(async () => ({ status, checkedAtIso: new Date().toISOString() }));

beforeEach(() => {
  apiKey = '';
  vi.useFakeTimers();
  Object.assign(host, { slots: [], effects: [], pending: [], dirty: false });
  doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  win = Object.assign(new EventTarget(), {
    setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms), clearTimeout: (id: number) => clearTimeout(id),
    setInterval: (fn: () => void, ms: number) => setInterval(fn, ms), clearInterval: (id: number) => clearInterval(id),
  });
  vi.stubGlobal('document', doc);
  vi.stubGlobal('window', win);
  vi.stubGlobal('navigator', { onLine: true });
  answer('online');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('checks on opening and every 3 minutes while the assistant is on screen', async () => {
  await render(true);
  expect(probe).toHaveBeenCalledTimes(1);
  await pass(360_000);
  expect(probe).toHaveBeenCalledTimes(3);
});

it('makes no request from another tab, then checks once on return', async () => {
  await render(true);
  await render(false);
  probe.mockClear();
  await pass(900_000);
  win.dispatchEvent(new Event('online'));
  win.dispatchEvent(new Event('focus'));
  await render();
  expect(probe).not.toHaveBeenCalled();
  await render(true);
  expect(probe).toHaveBeenCalledTimes(1);
  expect(probe).toHaveBeenCalledWith(false);
});

it('makes no request while the page is hidden, then checks once when shown', async () => {
  await render(true);
  await setVisible(false);
  probe.mockClear();
  await pass(900_000);
  expect(probe).not.toHaveBeenCalled();
  await setVisible(true);
  expect(probe).toHaveBeenCalledTimes(1);
});

it('stops offline retries off-tab and really re-checks on return', async () => {
  apiKey = 'test-key';
  answer('offline');
  await render(true);
  await pass(10_000);
  expect(probe.mock.calls.length).toBeGreaterThan(2);
  await render(false);
  probe.mockClear();
  await pass(300_000);
  expect(probe).not.toHaveBeenCalled();
  answer('online');
  await render(true);
  expect(probe).toHaveBeenCalledTimes(1);
  expect(probe).toHaveBeenCalledWith(true);
});

it('still checks a new key saved from another tab', async () => {
  await render(false);
  expect(probe).not.toHaveBeenCalled();
  win.dispatchEvent(new Event('dayrhythm:gemini-key-updated'));
  await render();
  expect(probe).toHaveBeenCalledExactlyOnceWith(true);
});
