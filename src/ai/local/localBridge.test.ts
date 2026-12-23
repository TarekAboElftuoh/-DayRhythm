import { afterEach, describe, expect, it, vi } from 'vitest';
import { embedTexts, E5_DIMENSIONS } from './embedClient';
import { completeWithLocalLlm } from './llmClient';
import { AI_EVENTS } from '../native/aiBridgeTypes';

type Message = { op: string; reqId: string; texts?: string[]; kind?: string };

function fakeNative(onMessage: (message: Message, emit: (event: string, detail: unknown) => void) => void) {
  const win = new EventTarget() as EventTarget & { DayRhythmAi: { postMessage: (raw: string) => void } };
  const sent: Message[] = [];
  const emit = (event: string, detail: unknown) => queueMicrotask(() => win.dispatchEvent(new CustomEvent(event, { detail })));
  win.DayRhythmAi = { postMessage: (raw) => { const message = JSON.parse(raw) as Message; sent.push(message); onMessage(message, emit); } };
  vi.stubGlobal('window', win);
  return sent;
}

afterEach(() => vi.unstubAllGlobals());

const prompt = { messages: [], jsonSchema: { type: 'object' }, maxTokens: 8 };

describe('local engine clients', () => {
  it('sends the e5 kind, leaves the prefix to native and normalizes vectors', async () => {
    const sent = fakeNative(({ reqId, texts }, emit) => emit(AI_EVENTS.embedResult, {
      reqId, latencyMs: 1, vectors: (texts ?? []).map(() => Array(E5_DIMENSIONS).fill(2)),
    }));
    const vectors = await embedTexts(Array(20).fill('شربت'), 'passage');
    expect(vectors).toHaveLength(20);
    expect(Math.hypot(...(vectors?.[0] ?? []))).toBeCloseTo(1);
    expect(sent.map((m) => [m.kind, m.texts?.length, m.texts?.[0]])).toEqual([['passage', 16, 'شربت'], ['passage', 4, 'شربت']]);
  });

  it('returns nothing for an engine error or a wrong vector size', async () => {
    fakeNative(({ reqId }, emit) => emit(AI_EVENTS.embedResult, { reqId, latencyMs: 1, vectors: [[1, 2]] }));
    expect(await embedTexts(['x'], 'query')).toBeUndefined();
  });

  it('refuses a prompt without a schema before it reaches the engine', async () => {
    const sent = fakeNative(() => undefined);
    await expect(completeWithLocalLlm({ ...prompt, jsonSchema: {} }, new AbortController().signal)).rejects.toMatchObject({ code: 'schema_required' });
    expect(sent).toEqual([]);
  });

  it('joins chunks, drops cut-off text and aborts the engine', async () => {
    let finishReason = 'stop';
    fakeNative(({ reqId, op }, emit) => {
      if (op !== 'llm.prompt') return;
      emit(AI_EVENTS.llmChunk, { reqId, deltaText: '{"a"', done: false });
      emit(AI_EVENTS.llmChunk, { reqId, deltaText: ':1}', done: true, finishReason });
    });
    expect(await completeWithLocalLlm(prompt, new AbortController().signal)).toBe('{"a":1}');
    finishReason = 'length';
    expect(await completeWithLocalLlm(prompt, new AbortController().signal)).toBeUndefined();

    const sent = fakeNative(() => undefined);
    const controller = new AbortController();
    const pending = completeWithLocalLlm(prompt, controller.signal);
    controller.abort();
    expect(await pending).toBeUndefined();
    expect(sent.map((m) => m.op)).toEqual(['llm.prompt', 'llm.abort']);
    expect(sent[1].reqId).toBe(sent[0].reqId);
  });
});
