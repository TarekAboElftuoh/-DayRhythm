/** Focus session: run, expire into a break, then late commands. */
import { describe, expect, it } from 'vitest';
import { completeFocusPomodoro, pauseFocusPomodoro, resumeFocusPomodoro, startFocusPomodoro } from '../../focus/focusSession';
import { settleExpiredPomodoro } from '../../focus/pomodoroExpiry';
import type { PomodoroState } from '../../../types/dayrhythm';

const idle: PomodoroState = {
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500,
  isRunning: false, completedCycles: 0, focusSession: null, endsAtMs: null,
} as PomodoroState;
const T0 = Date.parse('2026-03-02T08:00:00Z');
const block = { blockId: 'daytask_a', dateKey: '2026-03-02' };

describe('focus lifecycle', () => {
  it('pause and resume keep one session and one cycle', () => {
    let s = startFocusPomodoro(idle, { title: 'x', plannedMinutes: 50, block, nowMs: T0 });
    s = pauseFocusPomodoro(s, 2400, T0 + 600_000);
    s = resumeFocusPomodoro(s, 2400, T0 + 900_000);
    const done = settleExpiredPomodoro(s, s.endsAtMs!, s.endsAtMs!);
    expect(done.next.completedCycles).toBe(1);
    expect(done.writeBack?.result.actualMinutes).toBe(50);
  });

  it('"finish" during the break stops it and keeps the finished result', () => {
    const s = startFocusPomodoro(idle, { title: 'x', plannedMinutes: 25, block, nowMs: T0 });
    const inBreak = settleExpiredPomodoro(s, s.endsAtMs!, s.endsAtMs!).next;
    const again = completeFocusPomodoro(inBreak, 200, 'partial', s.endsAtMs! + 100_000);
    expect(again.writeBack).toBeNull();
    expect(again.next).toMatchObject({ phase: 'focus', isRunning: false, endsAtMs: null, remainingSeconds: 0 });
    expect(again.next.completedCycles).toBe(1);
    expect(again.next.focusSession).toBe(inBreak.focusSession);
  });
});
