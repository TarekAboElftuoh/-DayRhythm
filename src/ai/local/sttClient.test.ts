import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useVoiceInput } from '../../components/gemini/useVoiceInput';
import { releaseAiAccount, switchAiAccount } from '../memory/accountScope';
import { setProviderMode } from '../providerMode';
import { AI_EVENTS } from '../native/aiBridgeTypes';
import { installSttGuard, localSttReady, startLocalStt, sttDropPending, STT_MAX_MS, STT_RESULT_WAIT_MS, warmStt } from './sttClient';

// Server rendering drops state updates, so record what the hook writes.
const written = vi.hoisted(() => [] as unknown[]);
vi.mock('react', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react')>();
  return { ...actual, useState: (initial: unknown) => [initial, (value: unknown) => written.push(value)] };
});

type Sent = { op: string; reqId: string; uid: string; lang?: string };

function fakeNative(sttInstalled: boolean) {
  const sent: Sent[] = [];
  const startVoiceInput = vi.fn();
  const win = Object.assign(new EventTarget(), {
    DayRhythmNative: { startVoiceInput },
    DayRhythmAi: {
      postMessage: (raw: string) => {
        const message = JSON.parse(raw) as Sent;
        sent.push(message);
        if (message.op !== 'caps') return;
        queueMicrotask(() => win.dispatchEvent(new CustomEvent(AI_EVENTS.caps, { detail: {
          v: 1, platform: 'android', engines: { embed: false, llm: false, stt: sttInstalled, voiceprint: false },
          packs: sttInstalled ? [{ packId: 'stt-egyptian', state: 'ready' }] : [],
        } })));
      },
    },
  });
  const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', doc);
  return { win, doc, sent, startVoiceInput, ops: () => sent.map((m) => m.op).filter((op) => op.startsWith('stt.')) };
}

const result = (win: EventTarget) => win.dispatchEvent(new CustomEvent(AI_EVENTS.voiceResult, { detail: { text: 'مية' } }));

function renderVoiceHook() {
  let hook!: ReturnType<typeof useVoiceInput>;
  const Probe = () => {
    hook = useVoiceInput({ language: 'ar', input: 'سابق', setInput: () => undefined });
    return null;
  };
  renderToStaticMarkup(React.createElement(Probe));
  return hook;
}

const callbacks = () => ({ onStopped: vi.fn(), onDone: vi.fn() });

beforeEach(() => vi.stubGlobal('localStorage', (() => {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => map.set(k, v), removeItem: (k: string) => map.delete(k) };
})()));

afterEach(() => {
  releaseAiAccount();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('local dictation', () => {
  it('uses the native recognizer while readiness is unknown or the pack is missing', async () => {
    const native = fakeNative(false);
    renderVoiceHook().toggleVoiceInput();
    expect(native.startVoiceInput).toHaveBeenCalledWith('ar-EG');
    await warmStt();
    expect(localSttReady()).toBe(false);
    expect(native.ops()).toEqual([]);
  });

  it('records with the pack once it is ready and keeps the typed text as the base', async () => {
    const native = fakeNative(true);
    await warmStt();
    const hook = renderVoiceHook();
    hook.toggleVoiceInput();
    expect(native.ops()).toEqual(['stt.start']);
    expect(native.startVoiceInput).not.toHaveBeenCalled();
    expect(hook.voiceBaseInputRef.current).toBe('سابق');
    hook.recognitionRef.current?.stop();
    expect(native.ops()).toEqual(['stt.start', 'stt.stop']);
    result(native.win);
    expect(hook.recognitionRef.current).toBeNull();
  });

  it('stops at 30 s or when the app is hidden', () => {
    vi.useFakeTimers();
    const native = fakeNative(true);
    const timed = callbacks();
    startLocalStt('ar-EG', timed);
    vi.advanceTimersByTime(STT_MAX_MS);
    expect(timed.onStopped).toHaveBeenCalledTimes(1);
    result(native.win);
    expect(timed.onDone).toHaveBeenCalledTimes(1);

    const hidden = callbacks();
    startLocalStt('ar-EG', hidden);
    native.doc.visibilityState = 'hidden';
    native.doc.dispatchEvent(new Event('visibilitychange'));
    expect(hidden.onStopped).toHaveBeenCalledTimes(1);
    expect(native.ops()).toEqual(['stt.start', 'stt.stop', 'stt.start', 'stt.stop']);
  });

  it('drops the late text of the previous account, and only that one', () => {
    const native = fakeNative(true);
    switchAiAccount('uid-a', () => () => undefined);
    // The app's order: guard, then the chat listener, then a session.
    installSttGuard();
    const heard = vi.fn();
    native.win.addEventListener(AI_EVENTS.voiceResult, heard);
    const session = callbacks();
    startLocalStt('ar-EG', session);
    switchAiAccount('uid-b', () => () => undefined);
    expect(session.onDone).toHaveBeenCalledTimes(1);
    expect(native.sent.find((m) => m.op === 'stt.stop')?.uid).toBe('uid-a');
    result(native.win);
    expect(heard).not.toHaveBeenCalled();
    result(native.win);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('opens no new mic while a dropped result is still due', async () => {
    const native = fakeNative(true);
    await warmStt();
    installSttGuard();
    const heard = vi.fn();
    native.win.addEventListener(AI_EVENTS.voiceResult, heard);
    const hook = renderVoiceHook();
    hook.toggleVoiceInput();
    switchAiAccount('uid-b', () => () => undefined);
    hook.toggleVoiceInput();
    expect(sttDropPending()).toBe(true);
    expect(native.ops()).toEqual(['stt.start', 'stt.stop']);
    expect(native.startVoiceInput).not.toHaveBeenCalled();
    result(native.win);
    expect(heard).not.toHaveBeenCalled();
    hook.toggleVoiceInput();
    expect(native.ops()).toEqual(['stt.start', 'stt.stop', 'stt.start']);
    result(native.win);
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('leaves the note to the chat when an answer arrived, and clears it otherwise', () => {
    vi.useFakeTimers();
    const native = fakeNative(true);
    const order: string[] = [];
    native.win.addEventListener(AI_EVENTS.voiceResult, () => order.push('chat'));
    startLocalStt('ar-EG', { onStopped: vi.fn(), onDone: (answered) => order.push(`done:${answered}`) });
    result(native.win);
    startLocalStt('ar-EG', { onStopped: vi.fn(), onDone: (answered) => order.push(`done:${answered}`) })?.stop();
    vi.advanceTimersByTime(STT_RESULT_WAIT_MS);
    expect(order).toEqual(['chat', 'done:true', 'done:false']);
  });

  it('warns in Local Only mode before falling back to a recognizer that may go online', async () => {
    fakeNative(false);
    await warmStt();
    switchAiAccount('uid-a', () => () => undefined);
    setProviderMode('local');
    written.length = 0;
    renderVoiceHook().toggleVoiceInput();
    expect(written.join(' ')).toContain('ممكن يستخدم الإنترنت');
  });
});
