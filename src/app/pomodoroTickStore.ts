import { useSyncExternalStore } from 'react';
import type { PomodoroState } from '../types/dayrhythm';
import { pomodoroEndsAtMs, secondsUntil } from '../engines/focus/pomodoroClock';

let currentRemainingSec: number | null = null;
let anchor: { endsAtMs: number; totalSeconds: number } | null = null;
const listeners = new Set<() => void>();

function publish(sec: number): void {
  if (currentRemainingSec === sec) return;
  currentRemainingSec = sec;
  for (const listener of listeners) listener();
}

/** Anchors the countdown to a wall-clock end time, so throttled or stopped timers never drift. */
export function setPomodoroTickState(state: PomodoroState): void {
  anchor = state.isRunning
    ? { endsAtMs: pomodoroEndsAtMs(state) ?? Date.now() + state.remainingSeconds * 1000, totalSeconds: state.totalSeconds }
    : null;
  publish(anchor ? secondsUntil(anchor.endsAtMs, anchor.totalSeconds, Date.now()) : state.remainingSeconds);
}

export function getPomodoroTickRemaining(fallbackSec: number): number {
  if (anchor) return secondsUntil(anchor.endsAtMs, anchor.totalSeconds, Date.now());
  return currentRemainingSec ?? fallbackSec;
}

const LATE_MS = 5_000;
const SYNC_GRACE_MS = 3_000;
/** Unseen, the clock only has to catch the end. One wake a minute also survives a sleeping PC. */
const HIDDEN_WAKE_MS = 60_000;

/** Repaints on each second boundary and at once on return; calls `onExpire` one time. A late expiry waits for sync first. */
export function runPomodoroClock(onExpire: (endsAtMs: number) => void): () => void {
  if (!anchor) return () => {};
  const { endsAtMs, totalSeconds } = anchor;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let done = false;
  let expireAtMs: number | null = null;
  const tick = () => {
    if (done) return;
    clearTimeout(timer);
    const left = secondsUntil(endsAtMs, totalSeconds, Date.now());
    const hidden = document.hidden === true;
    if (!hidden || left <= 0) publish(left);
    if (left <= 0) {
      expireAtMs ??= Date.now() - endsAtMs > LATE_MS ? Date.now() + SYNC_GRACE_MS : Date.now();
      if (Date.now() < expireAtMs) {
        timer = setTimeout(tick, expireAtMs - Date.now());
        return;
      }
      done = true;
      onExpire(endsAtMs);
      return;
    }
    const leftMs = endsAtMs - Date.now();
    timer = setTimeout(tick, hidden ? Math.min(leftMs, HIDDEN_WAKE_MS) : leftMs % 1000 || 1000);
  };
  window.addEventListener('focus', tick);
  document.addEventListener('visibilitychange', tick);
  tick();
  return () => {
    done = true;
    clearTimeout(timer);
    window.removeEventListener('focus', tick);
    document.removeEventListener('visibilitychange', tick);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Subscribes locally to 1-second pomodoro ticks so the app root does not re-render every second. */
export function usePomodoroRemainingSeconds(pomodoro: PomodoroState): number {
  const liveSec = useSyncExternalStore(
    subscribe,
    () => (pomodoro.isRunning ? (currentRemainingSec ?? pomodoro.remainingSeconds) : pomodoro.remainingSeconds),
    () => pomodoro.remainingSeconds
  );
  return pomodoro.isRunning ? liveSec : pomodoro.remainingSeconds;
}
