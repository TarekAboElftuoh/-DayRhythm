import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiStreamGeminiChatClient } from './chatStream';
import { apiStreamGeminiSearchClient } from './chatNonStreamAndSearch';
import { getLastChatTrace } from './chatTrace';
import { GeminiTimeoutError, quotaForKey } from './quotaState';
import type { ChatRequestPayload, ChatStreamHandlers } from './config';
import type { GeminiModelPart } from '../../ai/toolLoop';

vi.mock('./config', async (importOriginal) => ({
  ...await importOriginal<typeof import('./config')>(),
  getGeminiApiKey: () => 'test-key',
}));

const send = vi.fn<typeof fetch>();
const onDelta = vi.fn();
const onDone = vi.fn();
const request: ChatRequestPayload = {
  message: 'ايه الاخبار ؟', settingsSnapshot: { appSettings: { waterRemindersEnabled: true } },
};
const run = (extra: Partial<ChatStreamHandlers> = {}) =>
  apiStreamGeminiChatClient(request, { onDelta, onDone, ...extra }).catch((error: unknown) => error);

const read: GeminiModelPart = {
  functionCall: { id: 'r1', name: 'get_settings', args: { path: 'appSettings.waterRemindersEnabled' } },
  thoughtSignature: 'sig-a',
};
const chunk = (parts: GeminiModelPart[]) => `data: ${JSON.stringify({ candidates: [{ content: { parts } }] })}\n\n`;
const sse = (...parts: GeminiModelPart[]) => async () => new Response(chunk(parts));
const json = (...parts: GeminiModelPart[]) => async () => Response.json({ candidates: [{ content: { parts } }] });
const http = (status: number, message = '') => async () => new Response(JSON.stringify({ error: { message } }), { status });
const hang = () => new Promise<Response>(() => {});
const serverError = 'data: {"error":{"code":500,"status":"INTERNAL"}}\n\n';
/** Shows «نص», then the connection drops. */
const broken = async () => {
  let pulls = 0;
  return new Response(new ReadableStream<Uint8Array>({
    pull(c) {
      if (pulls++) c.error(new TypeError('network lost'));
      else c.enqueue(new TextEncoder().encode(chunk([{ text: 'نص' }])));
    },
  }));
};
const url = (n: number) => String(send.mock.calls[n][0]);
const model = (n: number) => url(n).match(/models\/([^:]+):/)?.[1];
const body = (n: number) => JSON.parse(String(send.mock.calls[n][1]?.body));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', send);
  quotaForKey('reset');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it('recovers a broken stream with one silent JSON reply that replaces the partial', async () => {
  send.mockImplementationOnce(broken).mockImplementationOnce(json({ text: 'نص كامل' }));
  expect(await run()).toBe(true);
  expect(url(1)).toContain(':generateContent?');
  expect(model(1)).toBe(model(0));
  expect(onDelta.mock.calls).toEqual([['نص']]);
  expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ text: 'نص كامل' }));
});

it('moves an in-stream server error to another model, not to JSON', async () => {
  send.mockImplementationOnce(async () => new Response(serverError)).mockImplementationOnce(sse({ text: 'تمام' }));
  expect(await run()).toBe(true);
  expect(url(1)).toContain(':streamGenerateContent?');
  expect(model(1)).not.toBe(model(0));
});

it('still recovers silently when the server error follows visible text', async () => {
  send.mockImplementationOnce(async () => new Response(chunk([{ text: 'نص' }]) + serverError))
    .mockImplementationOnce(json({ text: 'نص كامل' }));
  expect(await run()).toBe(true);
  expect(url(1)).toContain(':generateContent?');
  expect(model(1)).toBe(model(0));
  expect(onDelta.mock.calls).toEqual([['نص']]);
});

it('makes no third request when that JSON recovery fails', async () => {
  send.mockImplementationOnce(broken).mockImplementation(http(503));
  expect(await run()).toMatchObject({ status: 503 });
  expect(send).toHaveBeenCalledTimes(2);
});

it('moves to another model after the one JSON retry fails, keeping the thinking level', async () => {
  send.mockImplementationOnce(async () => new Response('')).mockImplementationOnce(http(500))
    .mockImplementationOnce(sse({ text: 'تمام' }));
  expect(await run()).toBe(true);
  expect(model(1)).toBe(model(0));
  expect(model(2)).not.toBe(model(0));
  expect(body(1).generationConfig.thinkingConfig.thinkingLevel).toBe('low');
  for (let i = 0; i < 3; i++) expect(body(i).generationConfig).not.toHaveProperty('temperature');
});

it('restarts once on another model when a later hop stalls', async () => {
  const onStatus = vi.fn();
  send.mockImplementationOnce(sse(read)).mockImplementationOnce(hang).mockImplementationOnce(sse({ text: 'تمام' }));
  const turn = run({ onStatus });
  await vi.advanceTimersByTimeAsync(13_000);
  expect(await turn).toBe(true);
  expect(model(2)).not.toBe(model(0));
  expect(body(2).contents).toEqual(body(0).contents);
  expect(JSON.stringify(body(2).contents)).not.toContain('thoughtSignature');
  expect(onStatus).toHaveBeenCalledWith('أقرأ بيانات يومك');
  expect(onStatus).toHaveBeenCalledWith('النموذج الأول تأخر، أجرّب نموذجاً آخر');
});

it('does not restart a second time', async () => {
  send.mockImplementationOnce(sse(read)).mockImplementationOnce(hang)
    .mockImplementationOnce(sse(read)).mockImplementationOnce(hang);
  const turn = run();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(await turn).toBeInstanceOf(GeminiTimeoutError);
  expect(send).toHaveBeenCalledTimes(4);
});

it('tries one other model on a plain 400 and none on an invalid key', async () => {
  send.mockImplementation(http(400, 'INVALID_ARGUMENT'));
  await run();
  expect(send).toHaveBeenCalledTimes(2);
  expect(model(1)).not.toBe(model(0));
  send.mockReset().mockImplementation(http(400, 'API key not valid. Please pass a valid API key.'));
  expect(await run()).toMatchObject({ message: expect.stringContaining('مفتاح') });
  expect(send).toHaveBeenCalledTimes(1);
});

it('never spends more than ten requests in one turn', async () => {
  const thinking = http(400, 'thinking unsupported');
  send.mockImplementationOnce(http(503)).mockImplementationOnce(http(503)).mockImplementationOnce(sse(read));
  for (let hop = 2; hop <= 4; hop++) send.mockImplementationOnce(thinking).mockImplementationOnce(sse(read));
  send.mockImplementation(thinking);
  expect(await run()).toBeInstanceOf(GeminiTimeoutError);
  expect(send).toHaveBeenCalledTimes(10);
});

it('sends a network drop to the next model, and stops at once when offline', async () => {
  send.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockImplementationOnce(sse({ text: 'تمام' }));
  expect(await run()).toBe(true);
  expect(url(1)).toContain(':streamGenerateContent?');
  expect(model(1)).not.toBe(model(0));
  vi.stubGlobal('navigator', { onLine: false });
  send.mockReset().mockRejectedValue(new TypeError('Failed to fetch'));
  expect(await run()).toMatchObject({ message: expect.stringContaining('الإنترنت') });
  expect(send).toHaveBeenCalledTimes(1);
});

it('keeps a user stop as an abort during the JSON retry and after visible text', async () => {
  for (const first of [async () => new Response(''), broken]) {
    send.mockReset().mockImplementationOnce(first).mockImplementation(hang);
    const stop = new AbortController();
    const turn = run({ signal: stop.signal });
    await vi.advanceTimersByTimeAsync(100);
    stop.abort();
    expect(await turn).toMatchObject({ name: 'AbortError' });
    expect(send).toHaveBeenCalledTimes(2);
  }
});

it('traces speed facts without message text or key, and reports raw activity', async () => {
  const onActivity = vi.fn();
  send.mockImplementationOnce(sse({ text: 'تمام' }));
  await run({ onActivity });
  expect(onActivity).toHaveBeenCalled();
  expect(getLastChatTrace()).toMatchObject({ route: 'action', outcome: 'ok', attempts: 1, hops: 1, firstWordMs: 0 });
  expect(JSON.stringify(getLastChatTrace())).not.toMatch(/الاخبار|تمام|test-key|https/);
});

it('stops grounded search on a rejected key', async () => {
  send.mockImplementation(http(403));
  await expect(apiStreamGeminiSearchClient({ query: 'سعر الدولار' }, { onDelta, onDone })).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});
