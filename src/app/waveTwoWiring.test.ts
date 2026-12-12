import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DayTask, PomodoroState } from '../types/dayrhythm';
import {
  MED_EARLY_CONFIRM_EVENT,
  NATIVE_LAUNCH_ROUTES,
  NATIVE_LAUNCH_TASK_PREFIX,
} from '../services/nativeBridgeTypes';
import { applyNativeFocusAction, parseNativeFocusAction } from '../engines/focus/focusNativeActions';
import { resolveQuietToggleTransition } from './useQuietSanctuary';
import { dispatchLaunchAction, isNativeLaunchRoute } from './launchActionRouter';
import { handleWindowsQuickCaptureMessage } from './useWindowsQuickCaptureEffect';

const storage = new Map<string, string>();

beforeEach(() => {
  storage.clear();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (k: string) => storage.get(k) ?? null,
      setItem: (k: string, v: string) => { storage.set(k, v); },
      removeItem: (k: string) => { storage.delete(k); },
    },
  });
});

afterEach(() => vi.unstubAllGlobals());

function makeIdlePomodoro(): PomodoroState {
  return {
    phase: 'focus',
    presetMinutes: 25,
    remainingSeconds: 1500,
    totalSeconds: 1500,
    isRunning: false,
    completedCycles: 0,
    focusSession: null,
  };
}

describe('focus_toggle and quiet_toggle wiring (Gap 5)', () => {
  it('starts from idle, pauses while running, and resumes while paused on focus_toggle', () => {
    const parsed = parseNativeFocusAction({ action: 'focus_toggle', actionId: 'ft1', sessionId: '' });
    expect(parsed).toEqual({ action: 'focus_toggle', actionId: 'ft1', sessionId: '' });
    expect(parseNativeFocusAction({ kind: 'focus_toggle', actionId: 'ft2' })).toEqual({
      action: 'focus_toggle', actionId: 'ft2', sessionId: '',
    });

    const started = applyNativeFocusAction(makeIdlePomodoro(), parsed!, 1500, 10_000);
    expect(started.matched).toBe(true);
    expect(started.next.isRunning).toBe(true);
    expect(started.next.focusSession?.phase).toBe('running');

    const paused = applyNativeFocusAction(started.next, parsed!, 1200, 310_000);
    expect(paused.matched).toBe(true);
    expect(paused.next.isRunning).toBe(false);
    expect(paused.next.focusSession?.phase).toBe('paused');

    const resumed = applyNativeFocusAction(paused.next, parsed!, 1200, 320_000);
    expect(resumed.matched).toBe(true);
    expect(resumed.next.isRunning).toBe(true);
    expect(resumed.next.focusSession?.phase).toBe('running');
  });

  it('toggles quiet mode cleanly and respects explicit enabled/minutes', () => {
    expect(resolveQuietToggleTransition('normal')).toEqual({ mode: 'vibrate_only', durationMinutes: 30 });
    expect(resolveQuietToggleTransition('vibrate_only')).toEqual({ mode: 'normal', durationMinutes: 0 });
    expect(resolveQuietToggleTransition('normal', { enabled: true, minutes: 45 })).toEqual({ mode: 'vibrate_only', durationMinutes: 45 });
    expect(resolveQuietToggleTransition('mute_audio', { enabled: false })).toEqual({ mode: 'normal', durationMinutes: 0 });
    expect(resolveQuietToggleTransition('normal', { enabled: true, minutes: 0 })).toEqual({ mode: 'vibrate_only', durationMinutes: 0 });
  });
});

describe('locked native launch routes (Gap 7)', () => {
  it('locks exact route list and dispatches water, focus, next_dose, chat, voice, add_task, open_habits, open_schedule, open_task:', () => {
    expect([...NATIVE_LAUNCH_ROUTES]).toEqual([
      'water', 'focus', 'next_dose', 'chat', 'voice', 'add_task', 'open_habits', 'open_schedule',
    ]);
    expect(NATIVE_LAUNCH_TASK_PREFIX).toBe('open_task:');
    expect(MED_EARLY_CONFIRM_EVENT).toBe('dayrhythm:med-early-confirm');

    for (const r of NATIVE_LAUNCH_ROUTES) expect(isNativeLaunchRoute(r)).toBe(true);
    expect(isNativeLaunchRoute('open_task:t_42')).toBe(true);
    expect(isNativeLaunchRoute('open_task:')).toBe(false);
    expect(isNativeLaunchRoute('unknown_route')).toBe(false);

    const openDashboard = vi.fn();
    const openAssistant = vi.fn();
    const logWaterShortcut = vi.fn();
    const enableMeetingQuiet = vi.fn();
    const openFocus = vi.fn();
    const publishDeepLink = vi.fn();
    const handlers = { openDashboard, openAssistant, logWaterShortcut, enableMeetingQuiet, openFocus, publishDeepLink };

    dispatchLaunchAction('water', handlers);
    expect(logWaterShortcut).toHaveBeenCalledTimes(1);

    dispatchLaunchAction('focus', handlers);
    expect(openFocus).toHaveBeenCalledTimes(1);
    expect(publishDeepLink).toHaveBeenLastCalledWith({ kind: 'focus' });

    dispatchLaunchAction('next_dose', handlers);
    expect(publishDeepLink).toHaveBeenLastCalledWith({ kind: 'next_dose' });

    dispatchLaunchAction('chat', handlers);
    dispatchLaunchAction('voice', handlers);
    expect(openAssistant).toHaveBeenNthCalledWith(1, false);
    expect(openAssistant).toHaveBeenNthCalledWith(2, true);

    dispatchLaunchAction('add_task', handlers);
    dispatchLaunchAction('open_habits', handlers);
    dispatchLaunchAction('open_schedule', handlers);
    dispatchLaunchAction('open_task:t_99', handlers);
    expect(publishDeepLink).toHaveBeenCalledWith({ kind: 'add_task' });
    expect(publishDeepLink).toHaveBeenCalledWith({ kind: 'open_habits' });
    expect(publishDeepLink).toHaveBeenCalledWith({ kind: 'open_schedule' });
    expect(publishDeepLink).toHaveBeenCalledWith({ kind: 'open_task', taskId: 't_99' });
  });
});

describe('Windows native capture_task receiver & ack (Gap 8)', () => {
  it('creates an unplaced task from Windows QuickCaptureForm payload, preserves priority/durationMinutes, deduplicates, and sends quick-capture-ack', () => {
    const created: DayTask[] = [];
    const postMessage = vi.fn();
    const actionId = '0123456789abcdef0123456789abcdef';
    const payload = {
      actionId,
      text: 'مراجعة عقد الشقة 45 د !عاجل',
      timestampMs: Date.UTC(2026, 5, 15, 10, 0, 0),
      kind: 'capture_task',
      source: 'hotkey',
    };

    const res1 = handleWindowsQuickCaptureMessage(payload, {
      tasks: created, upsertTask: (t) => created.push(t), activeTimeZone: 'Africa/Cairo', postMessage,
    });
    expect(res1).toMatchObject({ handled: true, created: true, acked: true });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({
      id: `t_w_${actionId}`,
      title: 'مراجعة عقد الشقة',
      priority: 'high',
      durationMin: 45,
      scheduledDate: '2026-06-15',
    });
    expect(created[0].scheduledTime).toBeUndefined();
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: 'quick-capture-ack', actionId }));

    // Replay of same actionId -> no duplicate task, still re-acks so Windows clears draft
    const res2 = handleWindowsQuickCaptureMessage(JSON.stringify(payload), {
      tasks: created, upsertTask: (t) => created.push(t), activeTimeZone: 'Africa/Cairo', postMessage,
    });
    expect(res2).toEqual({ handled: true, created: false, acked: true });
    expect(created).toHaveLength(1);
    expect(postMessage).toHaveBeenCalledTimes(2);

    // Explicit priority & durationMinutes fields override defaults
    const res3 = handleWindowsQuickCaptureMessage({
      actionId: 'fedcba9876543210fedcba9876543210',
      text: 'تنظيف المكتب',
      timestampMs: Date.UTC(2026, 5, 15, 11, 0, 0),
      kind: 'capture_task',
      source: 'hotkey',
      priority: 'low',
      durationMinutes: 20,
    }, {
      tasks: created, upsertTask: (t) => created.push(t), activeTimeZone: 'Africa/Cairo', postMessage,
    });
    expect(res3.created).toBe(true);
    expect(created[1]).toMatchObject({ title: 'تنظيف المكتب', priority: 'low', durationMin: 20 });

    // Non-capture / malformed messages are ignored without writing storage or acking
    const beforeCalls = postMessage.mock.calls.length;
    expect(handleWindowsQuickCaptureMessage({ type: 'presence-state', state: 'idle' }, {
      tasks: created, upsertTask: (t) => created.push(t), activeTimeZone: 'Africa/Cairo', postMessage,
    })).toEqual({ handled: false, created: false, acked: false });
    expect(postMessage).toHaveBeenCalledTimes(beforeCalls);

    // If upsertTask throws, do NOT ack so Windows retains draft
    const resErr = handleWindowsQuickCaptureMessage({
      actionId: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      text: 'مهمة فاشلة',
      timestampMs: Date.UTC(2026, 5, 15, 12, 0, 0),
      kind: 'capture_task',
      source: 'hotkey',
    }, {
      tasks: created,
      upsertTask: () => { throw new Error('storage full'); },
      activeTimeZone: 'Africa/Cairo',
      postMessage,
    });
    expect(resErr).toEqual({ handled: true, created: false, acked: false });
    expect(postMessage).toHaveBeenCalledTimes(beforeCalls);
  });
});
