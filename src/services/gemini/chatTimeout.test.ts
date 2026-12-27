import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiStreamGeminiChatClient } from './chatStream';
import { apiStreamGeminiSearchClient } from './chatNonStreamAndSearch';
import { formatFriendlyGeminiErrorAr } from './errorsAndStatus';
import { GeminiTimeoutError, quotaForKey } from './quotaState';
import { GEMINI_ACTION_CHAIN } from './modelRouter';
import { lateAwareTimeout } from './roundTimers';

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

const encode = (text?: string) => new TextEncoder().encode(
  `data: ${JSON.stringify({ candidates: [{ content: { parts: text ? [{ text }] : [] } }] })}\n\n`);
/** A response whose body the test feeds by hand; it ignores the fetch signal. */
function live() {
  let body!: ReadableStreamDefaultController<Uint8Array>;
  const response = new Response(new ReadableStream<Uint8Array>({ start(c) { body = c; } }));
  return { response, push: (text?: string) => body.enqueue(encode(text)), close: () => body.close() };
}
const wait = (ms: number) => vi.advanceTimersByTimeAsync(ms);

it('drops a silent stream after 12 s and lets the next model answer', async () => {
  const first = live();
  send.mockResolvedValueOnce(first.response).mockImplementationOnce(ok);
  const turn = run();
  await wait(0);
  first.push();
  await wait(11_999);
  expect(send).toHaveBeenCalledTimes(1);
  await wait(1);
  expect(await turn).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
});

it('keeps visible partial text and asks no other model when the stream stalls', async () => {
  handlers.onDelta.mockClear();
  const first = live();
  send.mockResolvedValueOnce(first.response);
  const turn = run().catch((error: unknown) => error);
  await wait(0);
  first.push('أهلا');
  await wait(12_000);
  expect(await turn).toBeInstanceOf(GeminiTimeoutError);
  expect(send).toHaveBeenCalledTimes(1);
  expect(handlers.onDelta.mock.calls).toEqual([['أهلا']]);
});

it('lets a healthy reply type past 40 s', async () => {
  const first = live();
  send.mockResolvedValueOnce(first.response);
  const turn = run();
  await wait(0);
  for (let i = 0; i < 6; i++) {
    first.push('كلمة ');
    await wait(i < 5 ? 10_000 : 5_000);
  }
  first.close();
  expect(await turn).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
});

it('ends a reply at the 60 s cap even while chunks keep coming', async () => {
  const first = live();
  send.mockResolvedValueOnce(first.response);
  let settled: unknown;
  void run().catch((error: unknown) => { settled = error; });
  await wait(0);
  for (let i = 0; i < 6; i++) {
    first.push('كلمة ');
    expect(settled).toBeUndefined();
    await wait(10_000);
  }
  expect(settled).toBeInstanceOf(GeminiTimeoutError);
});

it.each([['first-bytes and turn', false], ['idle', true]])(
  'keeps a reply waiting in the buffer when the %s timer fires 30 s late', async (_name, streaming) => {
    const first = live();
    send.mockResolvedValueOnce(first.response);
    const turn = run();
    await wait(0);
    if (streaming) first.push('أهلا ');
    await wait(0);
    vi.setSystemTime(Date.now() + 30_000);
    await wait(streaming ? 12_000 : 13_000);
    first.push('تمام');
    first.close();
    expect(await turn).toBe(true);
    expect(send).toHaveBeenCalledTimes(1);
  });

it('gives any late timer exactly one 3 s grace', async () => {
  const fire = vi.fn();
  lateAwareTimeout(fire, 60_000);
  vi.setSystemTime(Date.now() + 30_000);
  await wait(60_000);
  vi.setSystemTime(Date.now() + 30_000);
  await wait(2_999);
  expect(fire).not.toHaveBeenCalled();
  await wait(1);
  expect(fire).toHaveBeenCalledTimes(1);
});

it.each([
  ['small talk', { message: 'مرحبا' }, 10_000],
  ['the fast route from the payload', { message: 'ايه الاخبار ؟', route: 'fast' as const }, 10_000],
  ['an action', { message: 'ايه الاخبار ؟' }, 13_000],
  ['the search route', { message: 'ايه الاخبار ؟', route: 'search' as const }, 15_000],
])('waits the first-bytes window of %s', async (_name, payload, ms) => {
  send.mockImplementationOnce(hang).mockImplementationOnce(ok);
  const turn = apiStreamGeminiChatClient(payload, handlers);
  await wait(ms - 1);
  expect(send).toHaveBeenCalledTimes(1);
  await wait(1);
  expect(await turn).toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
});

it('waits 15 s for grounded search', async () => {
  send.mockImplementation(hang);
  const turn = settle(apiStreamGeminiSearchClient({ query: 'سعر الدولار' }, handlers));
  await turn;
  expect(send).toHaveBeenCalledTimes(2);
  send.mockClear();
  const second = apiStreamGeminiSearchClient({ query: 'سعر الدولار' }, handlers).catch((e: unknown) => e);
  await wait(14_999);
  expect(send).toHaveBeenCalledTimes(1);
  await wait(30_000);
  await second;
});
