import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  VOICE_ALARM_EVENT,
  type VoiceAlarmState,
} from '../../services/voiceAlarmBridge';

const stateSlots: unknown[] = [];
let stateIdx = 0;
let cleanups: Array<() => void> = [];

const openAppSystemSettingsMock = vi.fn();

vi.mock('../../services/androidPermissions', () => ({
  openAppSystemSettings: () => openAppSystemSettingsMock(),
}));

vi.mock('react', async (orig) => {
  const actual = await orig<typeof import('react')>();
  return {
    ...actual,
    useState: (init: unknown) => {
      const idx = stateIdx++;
      if (!(idx in stateSlots)) {
        stateSlots[idx] = typeof init === 'function' ? (init as () => unknown)() : init;
      }
      const set = (next: unknown) => {
        stateSlots[idx] = typeof next === 'function'
          ? (next as (prev: unknown) => unknown)(stateSlots[idx])
          : next;
      };
      return [stateSlots[idx], set];
    },
    useRef: (init: unknown) => {
      const idx = stateIdx++;
      if (!(idx in stateSlots)) stateSlots[idx] = { current: init };
      return stateSlots[idx];
    },
    useCallback: <T extends (...args: never[]) => unknown>(fn: T) => fn,
    useEffect: (fn: () => void | (() => void)) => {
      const cleanup = fn();
      if (typeof cleanup === 'function') cleanups.push(cleanup);
    },
  };
});

import {
  getActiveEnrollCommand,
  isEnrollmentComplete,
  useVoiceEnrollment,
} from './useVoiceEnrollment';

function renderHook() {
  stateIdx = 0;
  return useVoiceEnrollment();
}

function makeState(patch: Partial<VoiceAlarmState> = {}): VoiceAlarmState {
  return {
    v: 1,
    supported: true,
    mic: 'granted',
    model: 'ready',
    enrolled: false,
    needsReenroll: false,
    phase: 'idle',
    counts: { done: 0, snooze: 0, dismiss: 0 },
    ...patch,
  };
}

describe('useVoiceEnrollment', () => {
  let win: EventTarget;
  let doc: EventTarget & { visibilityState: string };
  let postMessage: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    stateSlots.length = 0;
    stateIdx = 0;
    cleanups = [];
    openAppSystemSettingsMock.mockReset();

    postMessage = vi.fn();
    win = Object.assign(new EventTarget(), { DayRhythmVoice: { postMessage } });
    doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
  });

  afterEach(() => {
    for (const c of cleanups) c();
    vi.unstubAllGlobals();
  });

  it('computes active enrollment command in done -> snooze -> dismiss order', () => {
    expect(getActiveEnrollCommand({ done: 0, snooze: 0, dismiss: 0 })).toBe('done');
    expect(getActiveEnrollCommand({ done: 5, snooze: 2, dismiss: 0 })).toBe('snooze');
    expect(getActiveEnrollCommand({ done: 5, snooze: 5, dismiss: 4 })).toBe('dismiss');
    expect(getActiveEnrollCommand({ done: 5, snooze: 5, dismiss: 5 })).toBeNull();
    expect(isEnrollmentComplete({ done: 5, snooze: 5, dismiss: 5 })).toBe(true);
    expect(isEnrollmentComplete({ done: 5, snooze: 4, dismiss: 5 })).toBe(false);
  });

  it('stays hidden and sends nothing when DayRhythmVoice bridge is absent', () => {
    vi.stubGlobal('window', new EventTarget());
    const ctrl = renderHook();
    expect(ctrl.visible).toBe(false);
    expect(postMessage).not.toHaveBeenCalled();
  });

  it('stays hidden when bridge reports supported: false', () => {
    renderHook();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'status' }));

    win.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: makeState({ supported: false }) }));
    const ctrl = renderHook();
    expect(ctrl.visible).toBe(false);
  });

  it('routes startEnroll across blocked mic, denied mic, missing model, and ready states', () => {
    renderHook();

    win.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: makeState({ mic: 'blocked' }) }));
    renderHook().startEnroll();
    expect(openAppSystemSettingsMock).toHaveBeenCalledTimes(1);

    win.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: makeState({ mic: 'denied' }) }));
    renderHook().startEnroll();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'mic.request' }));

    win.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: makeState({ model: 'missing' }) }));
    renderHook().startEnroll();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'model.download' }));

    win.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: makeState() }));
    const readyCtrl = renderHook();
    expect(readyCtrl.visible).toBe(true);
    readyCtrl.startEnroll();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'enroll.start' }));
  });

  it('cancels active enrollment on hidden page and on unmount, and wires record/finish/delete', () => {
    renderHook();
    win.dispatchEvent(new CustomEvent(VOICE_ALARM_EVENT, { detail: makeState() }));

    const ctrl = renderHook();
    ctrl.startEnroll();
    ctrl.recordSample('done');
    ctrl.finishEnroll();

    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'enroll.record', command: 'done' }));
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'enroll.finish' }));

    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'enroll.cancel' }));

    postMessage.mockClear();
    renderHook().startEnroll();
    for (const c of cleanups.splice(0)) c();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'enroll.cancel' }));

    renderHook().confirmDeleteVoiceprint();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ v: 1, op: 'delete' }));
  });
});
