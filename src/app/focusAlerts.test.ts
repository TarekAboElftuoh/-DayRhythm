import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import type { PomodoroState } from '../types/dayrhythm';
import { useAlertSnoozeHandler } from './useAlertSnoozeHandler';
import { answerFocusAlert, focusAlertKey, runningBreakAlertKey } from './focusAlerts';
import { completeFocusPomodoro, pauseFocusPomodoro, startFocusPomodoro } from '../engines/focus/focusSession';
import { settleExpiredPomodoro } from '../engines/focus/pomodoroExpiry';
import { DEFAULT_POMODORO_STATE } from './pomodoroStorage';

const T0 = 1_800_000_000_000;
const END = T0 + 1_500_000;
const onBreak = (): PomodoroState => settleExpiredPomodoro(
  startFocusPomodoro(DEFAULT_POMODORO_STATE, { title: 't', plannedMinutes: 25, nowMs: T0 }), END, END).next;

describe('runningBreakAlertKey', () => {
  it('names the focus-end alert only while its break runs', () => {
    const state = onBreak();
    expect(runningBreakAlertKey(state)).toBe(focusAlertKey(END));
    expect(runningBreakAlertKey(pauseFocusPomodoro(state, 200, END + 60_000))).toBeNull();
    expect(runningBreakAlertKey(completeFocusPomodoro(state, 200, undefined, END + 60_000).next)).toBeNull();
    expect(runningBreakAlertKey(DEFAULT_POMODORO_STATE)).toBeNull();
  });
});

describe('a stopped break', () => {
  const store = new Map<string, string>();
  const native = { dismissAlertByKey: vi.fn(), cancelSnoozedAlert: vi.fn() };
  beforeEach(() => {
    vi.useFakeTimers({ now: END + 60_000 });
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    const win = Object.assign(new EventTarget(), { localStorage: storage, sessionStorage: storage, setTimeout, clearTimeout });
    vi.stubGlobal('window', win);
    vi.stubGlobal('localStorage', storage);
  });
  afterEach(() => { store.clear(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

  it('drops the pending repeat of "focus ended", so nothing rings afterwards', () => {
    const trigger = vi.fn();
    const noop = () => {};
    let snooze!: ReturnType<typeof useAlertSnoozeHandler>['handleSnoozeAlert'];
    const params = {
      lifeProfile: {}, setActiveAudioAlert: noop, setPersistentAlert: noop, setAlarmRinging: noop,
      emitCrossDeviceSync: noop, snoozeTimersRef: { current: [] }, triggerTaskAlert: trigger, showToast: noop,
    } as unknown as Parameters<typeof useAlertSnoozeHandler>[0];
    renderToStaticMarkup(createElement(() => { snooze = useAlertSnoozeHandler(params).handleSnoozeAlert; return null; }));
    const card = { id: focusAlertKey(END), occurrenceKey: focusAlertKey(END), category: 'pomodoro', emoji: '🍅', title: 'x' };
    // Left unanswered for a minute: it repeats 5 minutes later.
    snooze(card as unknown as PersistentAlertItem, undefined, { localOnly: true });
    answerFocusAlert(focusAlertKey(END));
    vi.advanceTimersByTime(10 * 60_000);
    expect(trigger).not.toHaveBeenCalled();
  });

  it('also closes the phone alert and its scheduled repeat', () => {
    (window as unknown as { DayRhythmNative: unknown }).DayRhythmNative = native;
    answerFocusAlert(focusAlertKey(END));
    expect(native.dismissAlertByKey).toHaveBeenCalledWith(focusAlertKey(END));
    expect(native.cancelSnoozedAlert).toHaveBeenCalledWith(focusAlertKey(END));
  });

  it('is wired: the alert carries the key, and a break that stops answers it', () => {
    const source = readFileSync('src/app/usePomodoroAndUndoEffects.ts', 'utf8');
    expect(source).toContain('occurrenceKey: focusAlertKey(res.endedAtMs)');
    expect(source).toContain('answerFocusAlert(');
  });
});
