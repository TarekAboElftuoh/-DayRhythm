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
    expect(sendVoiceCommand({ op: 'enroll.record', command: 'snooze' })).toBe(true);

    expect(postMessage).toHaveBeenNthCalledWith(1, JSON.stringify({ v: 1, op: 'status' }));
    expect(postMessage).toHaveBeenNthCalledWith(
      2,
      JSON.stringify({ v: 1, op: 'enroll.record', command: 'snooze' }),
    );
  });

  it('returns false safely if host postMessage throws', () => {
    stubWindow({
      postMessage: () => {
        throw new Error('bridge closed');
      },
    });
    expect(sendVoiceCommand({ op: 'delete' })).toBe(false);
  });

  it('validates and clamps incoming voice alarm payloads', () => {
    const valid = parseVoiceAlarmState({
      v: 1,
      supported: true,
      mic: 'granted',
      model: 'downloading',
      modelPct: 142,
      enrolled: false,
      needsReenroll: false,
      phase: 'recording',
      counts: { done: 7, snooze: -2, dismiss: 3 },
      error: 'too_noisy',
    });
    expect(valid).toEqual({
      v: 1,
      supported: true,
      mic: 'granted',
      model: 'downloading',
      modelPct: 100,
      enrolled: false,
      needsReenroll: false,
      phase: 'recording',
      counts: { done: 5, snooze: 0, dismiss: 3 },
      error: 'too_noisy',
    });

    const fromJson = parseVoiceAlarmState(JSON.stringify(valid));
    expect(fromJson).toEqual(valid);

    expect(parseVoiceAlarmState({ v: 2, supported: true })).toBeNull();
    expect(parseVoiceAlarmState('not-json')).toBeNull();
    expect(parseVoiceAlarmState(null)).toBeNull();
  });

  it('subscribes and unsubscribes cleanly on dayrhythm:voice-alarm', () => {
    const target = stubWindow({ postMessage: vi.fn() });
    const received: unknown[] = [];
    const unsub = subscribeVoiceAlarm((s) => received.push(s));

    const payload = {
      v: 1,
      supported: true,
      mic: 'granted',
      model: 'ready',
      enrolled: true,
      needsReenroll: false,
      phase: 'idle',
      counts: { done: 5, snooze: 5, dismiss: 5 },
    };

    target.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: { bad: true } }));
    target.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: payload }));
    expect(received).toHaveLength(1);
    expect(received[0]).toEqual(payload);

    unsub();
    target.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: payload }));
    expect(received).toHaveLength(1);
  });
});
