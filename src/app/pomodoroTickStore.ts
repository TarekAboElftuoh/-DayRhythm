import { useSyncExternalStore } from 'react';
import type { PomodoroState } from '../types/dayrhythm';

let currentRemainingSec: number | null = null;
const listeners = new Set<() => void>();

export function setPomodoroTickRemaining(sec: number): void {
  if (currentRemainingSec === sec) return;
  currentRemainingSec = sec;
  for (const listener of listeners) listener();
}

export function getPomodoroTickRemaining(fallbackSec: number): number {
  return currentRemainingSec ?? fallbackSec;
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
