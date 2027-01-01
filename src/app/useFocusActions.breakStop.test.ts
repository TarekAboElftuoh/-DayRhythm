import { createElement, createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PomodoroState } from '../types/dayrhythm';
import type { FocusController, UseFocusActionsParams } from './useFocusActions';
import { useFocusActions } from './useFocusActions';
import { runPomodoroClock, setPomodoroTickState } from './pomodoroTickStore';
import { mergeSyncedPomodoro, sanitizeSyncedPomodoro } from '../utils/waveOneSyncFields';
import { settleExpiredPomodoro } from '../engines/focus/pomodoroExpiry';
import { startFocusPomodoro } from '../engines/focus/focusSession';
import { DEFAULT_POMODORO_STATE } from './pomodoroStorage';

const T0 = 1_800_000_000_000;

/** A focus that ran out: the automatic 5 minute break is running, as on every device. */
function runningBreak(): PomodoroState {
  const focus = startFocusPomodoro(DEFAULT_POMODORO_STATE, { title: 't', plannedMinutes: 25, nowMs: T0 });
  return settleExpiredPomodoro(focus, T0 + 1_500_000, T0 + 1_500_000).next;
}

/** Runs one manual action and returns the state it leaves behind. */
function act(state: PomodoroState, action: (c: FocusController) => void): PomodoroState {
  const pomodoroRef = createRef<PomodoroState>() as { current: PomodoroState };
  pomodoroRef.current = state;
  let controller!: FocusController;
  let result = state;
  const noop = () => {};
  const params = {
    pomodoroRef, sanctuaryRef: { current: { type: 'none' } }, blocks: [], dateKey: '2027-01-15', prayers: [],
    lifeProfile: {}, bedtimeMin: 1380, wakeMin: 360, activeSanctuary: { type: 'none' },
    setPomodoro: (next: PomodoroState) => { result = next; }, syncPomodoro: noop, recordFocusWriteBack: noop,
    updateLifeProfileLocal: noop, showToast: noop,
  } as unknown as UseFocusActionsParams;
  renderToStaticMarkup(createElement(() => { controller = useFocusActions(params); return null; }));
  action(controller);
  return result;
}

const stops: Array<[string, (c: FocusController) => void]> = [
  ['pause', (c) => c.toggleRun(null)],
  ['finish', (c) => c.completeFocus()],
  ['reset', (c) => c.resetFocus()],
  ['focus preset', (c) => c.selectPreset(25)],
];

describe.each(stops)('a break stopped by %s', (_name, stop) => {
  beforeEach(() => {
    vi.useFakeTimers({ now: T0 + 1_560_000 });
    vi.stubGlobal('window', { addEventListener: () => {}, removeEventListener: () => {} });
    vi.stubGlobal('document', { hidden: false, addEventListener: () => {}, removeEventListener: () => {} });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const alertsAfter = (state: PomodoroState) => {
    const alert = vi.fn();
    setPomodoroTickState(state);
    const end = runPomodoroClock(alert);
    vi.advanceTimersByTime(20 * 60_000);
    end();
    return alert.mock.calls.length;
  };

  it('stops the break on the other device too, so no alert fires there', () => {
    const other = runningBreak();
    const stopped = sanitizeSyncedPomodoro(JSON.parse(JSON.stringify(act(other, stop))))!;
    expect(stopped.isRunning).toBe(false);
    const merged = mergeSyncedPomodoro(other, stopped) ?? other;
    expect(merged.isRunning).toBe(false);
    expect(alertsAfter(merged)).toBe(0);
  });

  it('is not restarted by a late echo of the running break', () => {
    const echo = runningBreak();
    const stopped = act(echo, stop);
    const merged = mergeSyncedPomodoro(stopped, echo) ?? stopped;
    expect(merged.isRunning).toBe(false);
    expect(alertsAfter(merged)).toBe(0);
  });

  it('still lets a session started afterwards through, even from a device with a slow clock', () => {
    const stopped = act(runningBreak(), stop);
    const later = startFocusPomodoro(stopped, { title: 'n', plannedMinutes: 25, nowMs: T0 });
    expect(mergeSyncedPomodoro(stopped, later)?.isRunning).toBe(true);
  });
});
