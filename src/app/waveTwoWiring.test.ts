import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PomodoroState } from '../types/dayrhythm';
import {
  MED_EARLY_CONFIRM_EVENT,
  NATIVE_LAUNCH_ROUTES,
  NATIVE_LAUNCH_TASK_PREFIX,
} from '../services/nativeBridgeTypes';
import { applyNativeFocusAction, parseNativeFocusAction } from '../engines/focus/focusNativeActions';
import { resolveQuietToggleTransition } from './useQuietSanctuary';
import { dispatchLaunchAction, isNativeLaunchRoute } from './launchActionRouter';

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
