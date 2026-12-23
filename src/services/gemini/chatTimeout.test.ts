import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiStreamGeminiChatClient } from './chatStream';
import { apiStreamGeminiSearchClient } from './chatNonStreamAndSearch';
import { formatFriendlyGeminiErrorAr } from './errorsAndStatus';
import { GeminiTimeoutError, quotaForKey } from './quotaState';
import { GEMINI_ACTION_CHAIN } from './modelRouter';

vi.mock('./config', async (importOriginal) => ({
  ...await importOriginal<typeof import('./config')>(),
  getGeminiApiKey: () => 'test-key',
}));

const send = vi.fn<typeof fetch>();
const handlers = { onDelta: vi.fn(), onDone: vi.fn() };
const run = (signal?: AbortSignal) => apiStreamGeminiChatClient({ message: 'ايه الاخبار ؟' }, { ...handlers, signal });
/** Never answers; rejects the way a browser does when its signal aborts. */
const hang = (_url: unknown, init?: RequestInit) => new Promise<Response>((_, reject) => {
  init?.signal?.addEventListener('abort', () =>
    reject(new DOMException('signal is aborted without reason', 'AbortError')), { once: true });
});
const ok = async () => new Response('data: {"candidates":[{"content":{"parts":[{"text":"تمام"}]}}]}\n');
const busy = async () => new Response('', { status: 503 });
const settle = async (turn: Promise<unknown>) => {
  const result = turn.catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(60_000);
  return result;
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', send);
  quotaForKey('reset');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  send.mockReset();
});

it('reports a calm timeout after three different models and starts no cooldown', async () => {
  send.mockImplementation(hang);
  const error = await settle(run());
  expect(error).toBeInstanceOf(GeminiTimeoutError);
  expect((error as Error).message).not.toMatch(/abort|مشغول|جرّب بعد/i);
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[0][0]).toContain('gemini-3.6-flash:');
  expect(send.mock.calls[1][0]).toContain('gemini-3.5-flash-lite:');
  expect(send.mock.calls[2][0]).toContain('gemini-4-hydrogen:');
  expect(quotaForKey('test-key').ready([...GEMINI_ACTION_CHAIN])).toHaveLength(3);
});

it('reports the timeout, not busy, when a 503 is followed by slow fallbacks', async () => {
  send.mockImplementationOnce(busy).mockImplementationOnce(hang).mockImplementationOnce(hang);
  expect(await settle(run())).toBeInstanceOf(GeminiTimeoutError);
  expect(send).toHaveBeenCalledTimes(3);
});

it('waits past a slow first model for the fallback answer', async () => {
  send.mockImplementationOnce(hang).mockImplementationOnce(ok);
  expect(await settle(run())).toBe(true);
});

it('keeps a user stop as an abort', async () => {
  send.mockImplementation(hang);
  const stop = new AbortController();
  const turn = run(stop.signal).catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(100);
  stop.abort();
  expect(await turn).toMatchObject({ name: 'AbortError' });
  expect(send).toHaveBeenCalledTimes(1);
});

it('times out grounded search in Arabic too', async () => {
  send.mockImplementation(hang);
  expect(await settle(apiStreamGeminiSearchClient({ query: 'سعر الدولار' }, handlers))).toBeInstanceOf(GeminiTimeoutError);
});

it.each([
  new DOMException('signal is aborted without reason', 'AbortError'),
  new Error('signal is aborted without reason'),
])('never shows the browser abort text (%s)', (error) => {
  expect(formatFriendlyGeminiErrorAr(error)).toBe(new GeminiTimeoutError().message);
});

it.each([429, 503])('caps grounded search at two requests on %i', async (status) => {
  send.mockImplementation(async () => new Response('', { status }));
  expect(await settle(apiStreamGeminiSearchClient({ query: 'سعر الدولار' }, handlers))).toMatchObject({ status });
  expect(send).toHaveBeenCalledTimes(2);
});
