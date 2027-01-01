import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PomodoroState } from '../types/dayrhythm';
import { getPomodoroTickRemaining, runPomodoroClock, setPomodoroTickState } from './pomodoroTickStore';
import { completeFocusPomodoro, pauseFocusPomodoro, startFocusPomodoro, updateFinishedFocusOutcome } from '../engines/focus/focusSession';
import { livePomodoroRemaining } from '../engines/focus/pomodoroClock';
import { settleExpiredPomodoro } from '../engines/focus/pomodoroExpiry';
import { mergeSyncedPomodoro } from '../utils/waveOneSyncFields';

const T0 = 1_800_000_000_000;
const MIN = 60_000;
const idle: PomodoroState = {
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500, isRunning: false, completedCycles: 0,
  focusSession: null,
};
const running = () => startFocusPomodoro(idle, { title: 't', plannedMinutes: 25, nowMs: T0 });
const onBreak = () => settleExpiredPomodoro(running(), T0 + 25 * MIN, T0 + 25 * MIN).next;

describe('wall-clock pomodoro', () => {
  let page: EventTarget;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    page = new EventTarget();
    vi.stubGlobal('window', new EventTarget());
    vi.stubGlobal('document', page);
  });
  afterEach(() => {
    setPomodoroTickState(idle);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('has zero drift after 5 minutes without a single tick', () => {
    setPomodoroTickState(running());
    vi.setSystemTime(T0 + 5 * MIN);
    expect(getPomodoroTickRemaining(1500)).toBe(1200);
  });

  it('completes once on return, at the real end time', () => {
    setPomodoroTickState(running());
    const onExpire = vi.fn();
    const stop = runPomodoroClock(onExpire);
    vi.setSystemTime(T0 + 27 * MIN);
    page.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(1_000);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(onExpire).not.toHaveBeenCalled();
    vi.advanceTimersByTime(2_000);
    page.dispatchEvent(new Event('visibilitychange'));
    expect(onExpire.mock.calls).toEqual([[T0 + 25 * MIN]]);
    stop();
    const res = settleExpiredPomodoro(running(), T0 + 25 * MIN, T0 + 27 * MIN);
    expect(res.next.focusSession?.updatedAtMs).toBe(T0 + 1);
    expect(res.writeBack?.block.blockId).toContain('free:');
    expect(res.writeBack?.result.actualMinutes).toBe(25);
    expect(livePomodoroRemaining(res.next, T0 + 27 * MIN)).toBe(180);
  });

  it('wakes once a minute while hidden, still ends on time, and is right at once on return', () => {
    setPomodoroTickState(running());
    const onExpire = vi.fn();
    const stop = runPomodoroClock(onExpire);
    Object.assign(page, { hidden: true });
    page.dispatchEvent(new Event('visibilitychange'));
    const wakes = vi.spyOn(globalThis, 'setTimeout');
    vi.advanceTimersByTime(10 * MIN);
    expect(wakes.mock.calls.length).toBeLessThanOrEqual(11);
    wakes.mockRestore();
    expect(getPomodoroTickRemaining(1500)).toBe(900);
    vi.advanceTimersByTime(15 * MIN);
    expect(onExpire.mock.calls).toEqual([[T0 + 25 * MIN]]);
    stop();
  });

  it('drops a late completion when sync cancels the clock first', () => {
    setPomodoroTickState(running());
    const onExpire = vi.fn();
    vi.setSystemTime(T0 + 40 * MIN);
    runPomodoroClock(onExpire)();
    vi.advanceTimersByTime(10_000);
    expect(onExpire).not.toHaveBeenCalled();
  });

  it.each([
    ['pause', () => pauseFocusPomodoro(running(), 900, T0 + 10 * MIN)],
    ['early finish', () => completeFocusPomodoro(running(), 900, 'partial', T0 + 10 * MIN).next],
  ] as const)('lets a %s made elsewhere beat a stale automatic completion', (_name, make) => {
    const other = make();
    const stale = settleExpiredPomodoro(running(), T0 + 25 * MIN, T0 + 40 * MIN).next;
    expect(mergeSyncedPomodoro(stale, other)?.focusSession).toEqual(other.focusSession);
    expect(mergeSyncedPomodoro(other, stale)).toBeUndefined();
  });

  it('settles to idle focus when the break also ran out', () => {
    const res = settleExpiredPomodoro(running(), T0 + 25 * MIN, T0 + 60 * MIN);
    expect(res.finished).toBe('break');
    expect(res.next).toMatchObject({ phase: 'focus', isRunning: false, remainingSeconds: 1500, endsAtMs: null, completedCycles: 1 });
  });

  it.each(['completed', 'partial'] as const)('picking %s does not restart the break at 5:00', (outcome) => {
    const before = onBreak();
    const now = T0 + 25 * MIN + 200_000;
    vi.setSystemTime(now);
    const { next } = updateFinishedFocusOutcome(before, outcome, now);
    expect(next.endsAtMs).toBe(before.endsAtMs);
    setPomodoroTickState(next);
    expect(getPomodoroTickRemaining(next.remainingSeconds)).toBe(100);
  });

  it.each([['focus', running, 1200], ['break', onBreak, 300]] as const)(
    'computes a synced running %s timer from its end time', (phase, make, expected) => {
      const remote = make();
      const synced = mergeSyncedPomodoro(idle, JSON.parse(JSON.stringify(remote)))!;
      expect(synced.phase).toBe(phase);
      const now = phase === 'focus' ? T0 + 5 * MIN : T0 + 25 * MIN;
      expect(livePomodoroRemaining(synced, now)).toBe(expected);
      expect(livePomodoroRemaining(synced, now + 100_000)).toBe(expected - 100);
    });
});
