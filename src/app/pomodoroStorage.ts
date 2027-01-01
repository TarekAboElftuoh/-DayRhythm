import type { PomodoroState } from '../types/dayrhythm';
import { livePomodoroRemaining } from '../engines/focus/pomodoroClock';
import { sanitizeSyncedPomodoro } from '../utils/waveOneSyncFields';

export const POMODORO_STORAGE_KEY = 'dayrhythm_pomodoro_v1';

export const DEFAULT_POMODORO_STATE: PomodoroState = {
  phase: 'focus',
  presetMinutes: 25,
  remainingSeconds: 25 * 60,
  totalSeconds: 25 * 60,
  isRunning: false,
  completedCycles: 0,
};

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function resolveStorage(storage?: StorageLike): StorageLike | undefined {
  if (storage) return storage;
  if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
    return globalThis.localStorage;
  }
  return undefined;
}

/** Persists pomodoro state locally so signed-out reloads preserve a running session. */
export function savePomodoroLocal(state: PomodoroState, storage?: StorageLike): void {
  try {
    resolveStorage(storage)?.setItem(POMODORO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

/** Restores locally saved pomodoro state and refreshes live remaining seconds if running. */
export function loadSavedPomodoro(nowMs = Date.now(), storage?: StorageLike): PomodoroState {
  try {
    const raw = resolveStorage(storage)?.getItem(POMODORO_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_POMODORO_STATE };
    const parsed = sanitizeSyncedPomodoro(JSON.parse(raw));
    if (!parsed) return { ...DEFAULT_POMODORO_STATE };
    if (!parsed.isRunning) return parsed;
    return { ...parsed, remainingSeconds: livePomodoroRemaining(parsed, nowMs) };
  } catch {
    return { ...DEFAULT_POMODORO_STATE };
  }
}
