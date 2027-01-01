import type { PomodoroState } from '../types/dayrhythm';
import { getAndroidBridge } from '../services/nativeBridgeTypes';
import { stopNativeAlerts } from '../utils/deviceHelpers';
import { addDismissedKeys } from './alarmOccurrenceGuard';
import { removeQueuedAlerts } from './alertQueue';

export const FOCUS_ALERT_ANSWERED_EVENT = 'dayrhythm:focus-alert-answered';

/** The same key the Android focus alarm uses for this end time, so one answer covers page and phone. */
export const focusAlertKey = (endedAtMs: number): string => `focus_pomodoro_${endedAtMs}`;

/** The "focus ended" alert that the running break belongs to. */
export function runningBreakAlertKey(state: PomodoroState): string | null {
  const endedAt = state.focusSession?.endsAtMs;
  return state.isRunning && state.phase === 'break' && endedAt ? focusAlertKey(endedAt) : null;
}

/** Closes that alert and every pending repeat of it: it would otherwise ring after the break was stopped. */
export function answerFocusAlert(key: string): void {
  addDismissedKeys([key]); // the page's own repeat timer checks this before it rings
  removeQueuedAlerts((item) => item.occurrenceKey === key);
  stopNativeAlerts(key);
  try { getAndroidBridge()?.cancelSnoozedAlert?.(key); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(FOCUS_ALERT_ANSWERED_EVENT, { detail: key }));
}
