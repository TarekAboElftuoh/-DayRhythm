import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { switchAiAccount } from '../../ai/memory/accountScope';
import { OFFLINE_REPLY } from './engineCopy';
import { GeminiTimeoutError } from '../../services/gemini/quotaState';
import { useGeminiChatController, type UseGeminiChatControllerParams } from './useGeminiChatController';

vi.mock('../../firebase/core', () => ({ db: {} }));
const fake = vi.hoisted(() => ({ chat: vi.fn(), grounded: vi.fn() }));
vi.mock('./sendChatTurn', () => ({ sendChatTurn: fake.chat }));
vi.mock('./sendGroundedTurn', () => ({ sendGroundedTurn: fake.grounded }));

let messages: PersistedChatMessage[];
let online = true;
const setStatus = vi.fn();

/** Renders the hook once and sends one message through it, as the composer does. */
async function send(text: string, lane?: 'maps' | 'search', abortControllerRef: { current: AbortController | null } = { current: null }, options?: { bypassCache?: boolean }) {
  let controller: ReturnType<typeof useGeminiChatController> | undefined;
  const nothing = () => undefined;
  const location = { lat: 30, lng: 31, nameAr: 'القاهرة', timeZone: 'Africa/Cairo' };
  const params = {
    setLoading: nothing, setStreamingMsgId: nothing, setStreamStatus: nothing, setGeminiStatus: setStatus,
    abortControllerRef, userScrolledUpRef: { current: false }, onGoogleSignIn: async () => undefined,
    onChangeMessages: (next: React.SetStateAction<PersistedChatMessage[]>) => { messages = typeof next === 'function' ? next(messages) : next; },
    activeLocation: location, userCoords: { lat: 30, lng: 31 }, setUserCoords: nothing, setGpsStatus: nothing,
    memories: [], messages, lifeProfile: {}, language: 'ar', contextSummary: '',
    calendarEvents: [], dayTasks: [], medications: [], habits: [], resolvedHabits: [], creativePlacements: [],
  } as unknown as UseGeminiChatControllerParams;
  const Probe = () => { controller = useGeminiChatController(params); return null; };
  renderToStaticMarkup(React.createElement(Probe));
  await controller?.sendMessage(text, lane, options);
}

beforeEach(() => {
  messages = [];
  online = true;
  vi.stubGlobal('navigator', { get onLine() { return online; } });
  vi.stubGlobal('window', { setTimeout, clearTimeout });
});
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks(); });

it('sends an app command to Gemini chat, water included', async () => {
  await send('شربت كوباية');
  expect(fake.chat).toHaveBeenCalledWith(expect.objectContaining({ query: 'شربت كوباية' }));
  expect(fake.grounded).not.toHaveBeenCalled();
  expect(messages).toMatchObject([{ role: 'user', mode: 'chat' }]);
});

it.each([
  ['علاج الصداع النصفي', undefined, 'search'],
  ['ضيف مهمة', 'search', 'search'],
] as const)('grounds «%s» in the right lane', async (text, forced, mode) => {
  await send(text, forced);
  expect(fake.grounded).toHaveBeenCalledWith(expect.objectContaining({ mode }));
  expect(fake.chat).not.toHaveBeenCalled();
});

it('answers offline without calling Gemini', async () => {
  online = false;
  await send('جدولي النهارده');
  expect(messages.at(-1)).toMatchObject({ role: 'model', text: OFFLINE_REPLY });
  expect(fake.chat).not.toHaveBeenCalled();
});

it.each([429, 503])('offers a retry and stays connected on %i', async (status) => {
  fake.chat.mockRejectedValueOnce(new Error(String(status)));
  await send('رتب يومي');
  expect(setStatus.mock.calls[0][0]({ connected: false })).toMatchObject({ connected: true, ok: true, status: 'degraded' });
  expect(messages.at(-1)?.text).toContain('جرّب بعد');
  expect(messages.at(-1)).toMatchObject({ error: true, retryPrompt: 'رتب يومي' });
});

it('writes nothing once the account has changed mid-turn', async () => {
  fake.chat.mockImplementationOnce(async () => {
    switchAiAccount('other', () => () => undefined);
    throw new Error('late failure');
  });
  await send('رتب يومي');
  expect(messages).toHaveLength(1);
});

it('stays connected and offers a retry when Gemini times out', async () => {
  fake.chat.mockRejectedValueOnce(new GeminiTimeoutError());
  await send('رتب يومي');
  expect(setStatus.mock.calls[0][0]({})).toMatchObject({ connected: true, ok: true, status: 'degraded' });
  expect(messages.at(-1)).toMatchObject({ text: new GeminiTimeoutError().message, error: true, retryPrompt: 'رتب يومي' });
});

it('leaves the active send running across a re-render and a second submit', async () => {
  const ref: { current: AbortController | null } = { current: null };
  let finish = () => {};
  fake.chat.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
  const first = send('رتب يومي', undefined, ref);
  const active = ref.current;
  await send('تاني', undefined, ref);
  expect(active?.signal.aborted).toBe(false);
  expect(ref.current).toBe(active);
  expect(fake.chat).toHaveBeenCalledTimes(1);
  finish();
  await first;
  expect(ref.current).toBeNull();
});

it.each([false, true])('retries without a second question bubble (partial reply: %s)', async (partial) => {
  fake.chat.mockImplementationOnce(async (args: { streamId: string }) => {
    if (partial) messages = [...messages, { id: args.streamId, role: 'model', mode: 'chat', text: 'نص' } as PersistedChatMessage];
    throw new GeminiTimeoutError();
  });
  await send('رتب يومي');
  await send('رتب يومي', undefined, { current: null }, { bypassCache: true });
  expect(messages).toMatchObject([{ role: 'user', text: 'رتب يومي' }]);
  expect(fake.chat.mock.calls[1][0].messages).toEqual([]);
});

it('keeps both bubbles when the same text is simply sent again', async () => {
  await send('رتب يومي');
  await send('رتب يومي');
  expect(messages.filter((m) => m.role === 'user')).toHaveLength(2);
});

it('does not cut off an actively streaming reply past 45s', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout });
  try {
    fake.chat.mockImplementationOnce(
      async (args: { signal: AbortSignal; onTextStarted?: () => void; streamId: string; onChangeMessages: (fn: (prev: PersistedChatMessage[]) => PersistedChatMessage[]) => void }) => {
        for (const stepMs of [20_000, 20_000, 15_000, 5_000]) {
          await new Promise<void>((resolve, reject) => {
            if (args.signal.aborted) { reject(new DOMException('Aborted', 'AbortError')); return; }
            const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
            args.signal.addEventListener('abort', onAbort, { once: true });
            globalThis.setTimeout(() => {
              args.signal.removeEventListener('abort', onAbort);
              args.onTextStarted?.();
              resolve();
            }, stepMs);
          });
        }
        expect(args.signal.aborted).toBe(false);
        args.onChangeMessages((prev) => [...prev, { id: args.streamId, role: 'model', mode: 'chat', text: 'رد طويل مكتمل' } as PersistedChatMessage]);
      }
    );
    const pending = send('اشرح خطة الأسبوع بالتفصيل');
    await vi.advanceTimersByTimeAsync(60_000);
    await pending;
    expect(messages.at(-1)).toMatchObject({ role: 'model', text: 'رد طويل مكتمل' });
    expect(messages.some((m) => m.error)).toBe(false);
  } finally {
    vi.useRealTimers();
  }
});

it('aborts cleanly when a stream stalls for 45s without chunks', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', { setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout });
  try {
    fake.chat.mockImplementationOnce(
      async (args: { signal: AbortSignal }) => new Promise<void>((_, reject) => {
        args.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
      })
    );
    const pending = send('رتب يومي');
    await vi.advanceTimersByTimeAsync(45_000);
    await pending;
    expect(messages.at(-1)).toMatchObject({
      error: true,
      retryPrompt: 'رتب يومي',
    });
    expect(messages.at(-1)?.text).toContain('استغرق وقتاً أطول من اللازم');
  } finally {
    vi.useRealTimers();
  }
});
