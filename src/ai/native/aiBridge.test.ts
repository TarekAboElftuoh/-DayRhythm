import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AI_CAPS_TIMEOUT_MS, aiRequest, aiSend, getAiCaps } from './aiBridge';
import { AI_EVENTS, type AiBridgeWindow, type AiCaps } from './aiBridgeTypes';

const CAPS: AiCaps = {
  v: 1,
  platform: 'android',
  packs: [],
  engines: { embed: false, llm: false, stt: false, voiceprint: false },
};

type Sent = { op: string; reqId: string; uid: string; type: string; v: number; packId?: string };

describe('aiBridge', () => {
  let win: EventTarget & Pick<AiBridgeWindow, 'DayRhythmAi' | 'DayRhythmNative' | 'chrome'>;
  let sent: Sent[];
  const emit = (name: string, detail: unknown) => win.dispatchEvent(new CustomEvent(name, { detail }));
  const record = (message: string) => void sent.push(JSON.parse(message) as Sent);

  beforeEach(() => {
    vi.useFakeTimers();
    sent = [];
    win = new EventTarget();
    vi.stubGlobal('window', win);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('talks to the Android AI listener', async () => {
    win.DayRhythmNative = {};
    win.DayRhythmAi = { postMessage: record };
    const result = getAiCaps({ uid: 'u1' });
    expect(sent[0]).toMatchObject({ type: 'ai', v: 1, op: 'caps', uid: 'u1' });
    expect(sent[0].reqId).toBeTruthy();
    emit(AI_EVENTS.caps, CAPS);
    await expect(result).resolves.toEqual({ ok: true, data: CAPS });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('talks to WebView2, including a synchronous answer', async () => {
    win.chrome = {
      webview: {
        postMessage: (message) => {
          record(message);
          emit(AI_EVENTS.caps, { ...CAPS, platform: 'windows' });
        },
      },
    };
    await expect(getAiCaps()).resolves.toMatchObject({ ok: true, data: { platform: 'windows' } });
    expect(sent).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('times out on an old Windows app that stays silent', async () => {
    win.chrome = { webview: { postMessage: record } };
    const remove = vi.spyOn(win, 'removeEventListener');
    const settled = vi.fn();
    const result = getAiCaps().then((r) => (settled(), r));
    await vi.advanceTimersByTimeAsync(AI_CAPS_TIMEOUT_MS - 1);
    expect(settled).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await expect(result).resolves.toEqual({ ok: false, reason: 'timeout' });
    expect(remove).toHaveBeenCalledWith(AI_EVENTS.caps, expect.any(Function));
  });

  it('reports an old APK without the AI listener as a timeout', async () => {
    win.DayRhythmNative = {};
    await expect(getAiCaps()).resolves.toEqual({ ok: false, reason: 'timeout' });
  });

  it('is unavailable at once in a plain browser', async () => {
    await expect(getAiCaps()).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(aiSend('account.set', { uid: '' })).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('puts the account.set uid into the envelope, including sign-out', () => {
    win.DayRhythmAi = { postMessage: record };
    aiSend('account.set', { uid: 'u1' });
    aiSend('account.set', { uid: '' });
    expect(sent.map((m) => m.uid)).toEqual(['u1', '']);
  });

  it('ignores answers that belong to another request', async () => {
    win.DayRhythmAi = { postMessage: record };
    const embed = aiRequest('embed', { texts: ['a'], kind: 'query' });
    const pack = aiRequest('pack.status', { packId: 'llm-qwen35-4b' });
    emit(AI_EVENTS.embedResult, { reqId: 'other', vectors: [[9]], latencyMs: 1 });
    emit(AI_EVENTS.packProgress, { packId: 'rt-llama-win', state: 'ready' });
    emit(AI_EVENTS.embedResult, { reqId: sent[0].reqId, vectors: [[1]], latencyMs: 2 });
    emit(AI_EVENTS.packProgress, { packId: 'llm-qwen35-4b', state: 'absent' });
    await expect(embed).resolves.toMatchObject({ ok: true, data: { vectors: [[1]] } });
    await expect(pack).resolves.toMatchObject({ ok: true, data: { state: 'absent' } });
  });

  it('aborts, and sends nothing when already aborted', async () => {
    win.DayRhythmAi = { postMessage: record };
    const controller = new AbortController();
    const result = getAiCaps({ signal: controller.signal });
    controller.abort();
    await expect(result).resolves.toEqual({ ok: false, reason: 'aborted' });
    await expect(getAiCaps({ signal: controller.signal })).resolves.toEqual({ ok: false, reason: 'aborted' });
    expect(sent).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps the envelope fields over args and survives a throwing host', async () => {
    win.DayRhythmAi = { postMessage: record };
    aiSend('llm.abort', { op: 'x', type: 'x' } as unknown as Record<string, never>, { reqId: 'r1' });
    expect(sent[0]).toMatchObject({ type: 'ai', op: 'llm.abort', reqId: 'r1', uid: '' });
    win.DayRhythmAi = { postMessage: () => { throw new Error('gone'); } };
    await expect(getAiCaps()).resolves.toEqual({ ok: false, reason: 'unavailable' });
    expect(vi.getTimerCount()).toBe(0);
  });
});
