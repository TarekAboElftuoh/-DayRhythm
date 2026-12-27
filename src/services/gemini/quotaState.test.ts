import { sendChatTurn, type SendChatTurnArgs } from '../../components/gemini/sendChatTurn';
import { dropFailedAttempt } from '../../components/gemini/useGeminiChatController';
import type { PersistedChatMessage } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { apiStreamGeminiChatClient } from './chatStream';
import { buildChatSystemInstruction } from './chatPromptBuilder';
import { checkGeminiStatus } from './errorsAndStatus';
import { formatGeminiChatError } from '../../components/gemini/geminiChatErrorHelper';
import { GEMINI_ACTION_CHAIN, GEMINI_FAST_CHAIN, rememberWorkingModel, resolveGeminiModelOrder } from './modelRouter';
import { getGeminiApiKey, setGeminiApiKey, resetGeminiApiKey, DEFAULT_GEMINI_API_KEY } from './config';
import { GeminiBusyError, quotaForKey, roundError } from './quotaState';

const request = { message: 'ضيف مهمة' };
const handlers = { onDelta: vi.fn(), onDone: vi.fn() };
const run = () => apiStreamGeminiChatClient(request, handlers);
const send = vi.fn<typeof fetch>();
beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('window', {});
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  });
  vi.stubGlobal('fetch', send);
  quotaForKey('reset');
  setGeminiApiKey(' personal-key ');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  send.mockReset();
});

it.each([429, 503])('caps HTTP %i at three different models and preserves status through translation', async (status) => {
  send.mockImplementation(async () => new Response(JSON.stringify({
    error: { message: 'Please try later', details: [{ retryDelay: '31.5s' }] },
  }), { status }));
  const error = await run().catch((e: unknown) => e);
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[0][0]).toContain('gemini-3.6-flash:');
  expect(send.mock.calls[1][0]).toContain('gemini-3.5-flash-lite:');
  expect(send.mock.calls[2][0]).toContain('gemini-4-hydrogen:');
  expect(formatGeminiChatError(error, false)).toMatchObject({ isTransientRate: true, errMsg: expect.stringContaining('جرّب بعد 32') });
  expect(quotaForKey('personal-key').ready([...GEMINI_ACTION_CHAIN])).toEqual([]);
  expect(await checkGeminiStatus(true)).toMatchObject({ ok: false, connected: false, status: 'degraded' });
});

it('counts thinking retries and SSE busy responses within the same budget', async () => {
  send.mockResolvedValueOnce(new Response(JSON.stringify({ error: { message: 'thinking unsupported' } }), { status: 400 }))
    .mockResolvedValueOnce(new Response('data: {"error":{"code":503,"message":"Busy"}}\n'))
    .mockResolvedValueOnce(new Response('', { status: 503 }));
  await expect(run()).rejects.toMatchObject({ status: 503 });
  expect(send).toHaveBeenCalledTimes(3);
  expect(send.mock.calls[0][0]).toContain('gemini-3.6-flash:');
  expect(send.mock.calls[1][0]).toBe(send.mock.calls[0][0]);
  expect(send.mock.calls[2][0]).toContain('gemini-3.5-flash-lite:');
});

it('keeps the personal key, separates cooldowns and restores the configured default', async () => {
  expect(getGeminiApiKey()).toBe('personal-key');
  send.mockImplementation(async () => new Response('', { status: 429 }));
  await expect(run()).rejects.toMatchObject({ status: 429 });
  setGeminiApiKey('other-key');
  send.mockResolvedValueOnce(new Response('', { status: 401 }));
  await expect(run()).rejects.toThrow(/مفتاح/);
  expect(send.mock.calls[3][0]).toContain('gemini-3.6-flash:streamGenerateContent?alt=sse');
  expect(send.mock.calls[3][0]).not.toContain('key=');
  expect(new Headers(send.mock.calls[3][1]?.headers).get('x-goog-api-key')).toBe('other-key');
  expect(send).toHaveBeenCalledTimes(4);
  expect(resetGeminiApiKey()).toBe(DEFAULT_GEMINI_API_KEY);
  expect(getGeminiApiKey()).toBe(DEFAULT_GEMINI_API_KEY);
});

it.each([
  ['2026-03-08T09:30:00Z', '2026-03-09T07:00:00Z'],
  ['2026-11-01T08:30:00Z', '2026-11-02T08:00:00Z'],
])('pauses daily quotas until Pacific midnight from %s', (start, end) => {
  vi.useFakeTimers().setSystemTime(new Date(start));
  expect(roundError(429, { details: [{ quotaId: 'GenerateRequestsPerDayPerModel' }] }))
    .toMatchObject({ retryAt: Date.parse(end) });
});

it('waits once for a short cooldown without spending a request', async () => {
  vi.useFakeTimers();
  const quota = quotaForKey('personal-key');
  for (const model of GEMINI_ACTION_CHAIN) quota.pause(model, new GeminiBusyError(503, Date.now() + 20_000));
  send.mockResolvedValueOnce(new Response('data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n'));
  const turn = run();
  expect(send).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(20_000);
  await expect(turn).resolves.toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
});

it('expires a successful fallback even while it is still being used', () => {
  vi.useFakeTimers();
  rememberWorkingModel('fast', GEMINI_FAST_CHAIN[1]);
  expect(resolveGeminiModelOrder('fast')[0]).toBe('gemini-3.6-flash');
  vi.advanceTimersByTime(9 * 60_000);
  rememberWorkingModel('fast', GEMINI_FAST_CHAIN[1]);
  vi.advanceTimersByTime(60_000);
  expect(resolveGeminiModelOrder('fast')).toEqual(['gemini-3.5-flash-lite', 'gemini-3.6-flash']);
});

it('preserves learned examples alongside a long profile', () => {
  const { systemInstruction } = buildChatSystemInstruction({
    ...request, contextSummary: 'x'.repeat(2657), learnedContext: 'مثال محفوظ',
  });
  expect(systemInstruction).toContain('مثال محفوظ');
  expect(systemInstruction).not.toContain('updatedStartTime24');
});

it('marks a no-proposal warning for Retry, which then replaces it, and never caches it', async () => {
  send.mockImplementation(async () => new Response('data: {"candidates":[{"content":{"parts":[{"text":"تم تجهيز الحدث للتأكيد."}]}}]}\n'));
  let messages: PersistedChatMessage[] = [{ id: 'u-1', role: 'user', mode: 'chat', text: request.message }];
  const args = {
    query: request.message, normalizedQueryKey: 'ghost', bypassCache: false,
    streamId: 'm-1', startedAt: Date.now(), signal: new AbortController().signal,
    activeLocation: { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30, lng: 31, timeZone: 'Africa/Cairo', tzOffsetHours: 2 },
    lifeProfile: DEFAULT_LIFE_PROFILE,
    messages: [], language: 'ar', contextSummary: '', serializedMemories: [], memoriesCount: 0,
    calendarEvents: [], dayTasks: [], medications: [], habits: [], resolvedHabits: [], creativePlacements: [],
    onChangeMessages: (next) => { messages = typeof next === 'function' ? next(messages) : next; },
    setStreamStatus: vi.fn(), setStreamingMsgId: vi.fn(), setGeminiStatus: vi.fn(),
  } satisfies SendChatTurnArgs;
  await sendChatTurn(args);
  expect(messages).toHaveLength(2);
  expect(messages[1]).toMatchObject({ error: true, retryPrompt: request.message, text: expect.stringContaining('لم يتغيّر شيء') });
  expect(dropFailedAttempt(messages, request.message, 'chat')).toEqual([]);
  await sendChatTurn(args);
  expect(send).toHaveBeenCalledTimes(2);
});

it.each([429, 503])('does not restart the budget in sendChatTurn for %i', async (status) => {
  send.mockImplementation(async () => new Response('Busy', { status }));
  const args = {
    query: request.message, normalizedQueryKey: request.message, bypassCache: true,
    streamId: 'test', startedAt: Date.now(), signal: new AbortController().signal,
    activeLocation: { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30, lng: 31, timeZone: 'Africa/Cairo', tzOffsetHours: 2 },
    lifeProfile: DEFAULT_LIFE_PROFILE,
    messages: [], language: 'ar', contextSummary: '', serializedMemories: [], memoriesCount: 0,
    calendarEvents: [], dayTasks: [], medications: [], habits: [], resolvedHabits: [], creativePlacements: [],
    onChangeMessages: vi.fn(), setStreamStatus: vi.fn(), setStreamingMsgId: vi.fn(), setGeminiStatus: vi.fn(),
  } satisfies SendChatTurnArgs;
  await expect(sendChatTurn(args)).rejects.toMatchObject({ status });
  expect(send).toHaveBeenCalledTimes(3);
});

it('routes simple greetings to the fast chain with lean context', async () => {
  send.mockResolvedValueOnce(new Response('data: {"candidates":[{"content":{"parts":[{"text":"hello"}]}}]}\n'));
  await apiStreamGeminiChatClient({ message: 'مرحبا', contextSummary: 'x'.repeat(800) }, handlers);
  expect(send.mock.calls[0][0]).toContain('gemini-3.5-flash-lite:');
  const body = JSON.parse(String(send.mock.calls[0][1]?.body));
  expect(body.systemInstruction.parts[0].text).not.toContain('x'.repeat(601));
});

it.each([429, 503])('answers from the fallback model on the second request after %i', async (status) => {
  send.mockResolvedValueOnce(new Response('', { status }))
    .mockResolvedValueOnce(new Response('data: {"candidates":[{"content":{"parts":[{"text":"ok"}]}}]}\n'));
  const onDone = vi.fn();
  await expect(apiStreamGeminiChatClient(request, { onDelta: vi.fn(), onDone })).resolves.toBe(true);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1][0]).toContain('gemini-3.5-flash-lite:');
  expect(onDone).toHaveBeenCalledTimes(1);
  expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ model: 'gemini-3.5-flash-lite' }));
});
