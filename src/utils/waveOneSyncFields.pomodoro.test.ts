import { describe, expect, it } from 'vitest';
import { mergeSyncedPomodoro } from './waveOneSyncFields';
import type { PomodoroState } from '../types/dayrhythm';

const session = (id: string, updatedAtMs: number, phase: 'running' | 'finished' = 'running') => ({
  id, title: id, plannedMinutes: 25, elapsedMinutes: 0, startedAtMs: 1000, updatedAtMs,
  endsAtMs: 5000, phase,
});
const state = (id: string | null, updatedAtMs = 0, over: Partial<PomodoroState> = {}): PomodoroState => ({
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500, isRunning: true, completedCycles: 0,
  focusSession: id === null ? null : session(id, updatedAtMs), ...over,
});
const settle = (a: PomodoroState, b: PomodoroState) => ({
  a: mergeSyncedPomodoro(a, b) ?? a,
  b: mergeSyncedPomodoro(b, a) ?? b,
});

describe('mergeSyncedPomodoro convergence', () => {
  it('two different running sessions converge to the newer one on both devices', () => {
    const r = settle(state('s-a', 2000), state('s-b', 3000));
    expect(r.a.focusSession?.id).toBe('s-b');
    expect(r.b.focusSession?.id).toBe('s-b');
    expect(r.a).toEqual(r.b);
  });

  it('equal timestamps break the tie by id, identically in both directions', () => {
    const r = settle(state('s-a', 2000), state('s-b', 2000));
    expect(r.a.focusSession?.id).toBe('s-b');
    expect(r.b).toEqual(r.a);
  });

  it('older different session never overrides a newer local one', () => {
    expect(mergeSyncedPomodoro(state('s-b', 3000), state('s-a', 2000))).toBeUndefined();
  });

  it('a newer finished session wins over a stale running one', () => {
    const ended = state('s-a', 4000, { isRunning: false });
    ended.focusSession = session('s-a', 4000, 'finished');
    expect(mergeSyncedPomodoro(state('s-a', 2000), ended)?.focusSession?.phase).toBe('finished');
    expect(mergeSyncedPomodoro(ended, state('s-a', 2000))).toBeUndefined();
  });

  it('a cleared session clears a stopped local session but not a running one', () => {
    const stopped = state('s-a', 2000, { isRunning: false });
    const cleared = state(null, 0, { isRunning: false });
    expect(mergeSyncedPomodoro(stopped, cleared)?.focusSession).toBeNull();
    expect(mergeSyncedPomodoro(state('s-a', 2000), cleared)).toBeUndefined();
  });
});
