import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VOICE_ALARM_EVENT,
  hasVoiceAlarmBridge,
  parseVoiceAlarmState,
  sendVoiceCommand,
  subscribeVoiceAlarm,
} from './voiceAlarmBridge';

function stubWindow(dayRhythmVoice?: unknown): EventTarget {
  const target = new EventTarget();
  const win = Object.assign(target, dayRhythmVoice !== undefined ? { DayRhythmVoice: dayRhythmVoice } : {});
  vi.stubGlobal('window', win);
  return target;
}

describe('voiceAlarmBridge', () => {
  beforeEach(() => {
    stubWindow(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reports bridge absent when DayRhythmVoice is missing or invalid', () => {
    expect(hasVoiceAlarmBridge()).toBe(false);
    expect(sendVoiceCommand({ op: 'status' })).toBe(false);

    stubWindow({ postMessage: 'not-a-fn' });
    expect(hasVoiceAlarmBridge()).toBe(false);
  });

  it('posts versioned JSON messages when DayRhythmVoice is present', () => {
    const postMessage = vi.fn();
    stubWindow({ postMessage });

    expect(hasVoiceAlarmBridge()).toBe(true);
    expect(sendVoiceCommand({ op: 'status' })).toBe(true);
    expect(sendVoiceCommand({ op: 'mic.request' })).toBe(true);

    expect(postMessage).toHaveBeenNthCalledWith(1, JSON.stringify({ v: 1, op: 'status' }));
    expect(postMessage).toHaveBeenNthCalledWith(2, JSON.stringify({ v: 1, op: 'mic.request' }));
  });

  it('returns false safely if host postMessage throws', () => {
    stubWindow({
      postMessage: () => {
        throw new Error('bridge closed');
      },
    });
    expect(sendVoiceCommand({ op: 'status' })).toBe(false);
  });

  it('validates payloads and drops the fields older APKs still send', () => {
    const state = parseVoiceAlarmState({
      v: 1, supported: true, mic: 'denied', testMode: false, model: 'ready', enrolled: true,
    });
    expect(state).toEqual({ v: 1, supported: true, mic: 'denied', testMode: false });
    expect(parseVoiceAlarmState(JSON.stringify(state))).toEqual(state);

    expect(parseVoiceAlarmState({ v: 2, supported: true, mic: 'granted' })).toBeNull();
    expect(parseVoiceAlarmState({ v: 1, supported: true, mic: 'maybe' })).toBeNull();
    expect(parseVoiceAlarmState('not-json')).toBeNull();
    expect(parseVoiceAlarmState(null)).toBeNull();
  });

  it('subscribes and unsubscribes cleanly on dayrhythm:voice-alarm', () => {
    const target = stubWindow({ postMessage: vi.fn() });
    const received: unknown[] = [];
    const unsub = subscribeVoiceAlarm((s) => received.push(s));
    const payload = { v: 1, supported: true, mic: 'granted' };

    target.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: { bad: true } }));
    target.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: payload }));
    expect(received).toEqual([payload]);

    unsub();
    target.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: payload }));
    expect(received).toHaveLength(1);
  });
});
