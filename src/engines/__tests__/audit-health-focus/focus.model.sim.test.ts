/** Random focus commands over simulated days, checked against wall-clock truth. */
import { describe, expect, it } from 'vitest';
import {
  completeFocusPomodoro, extendFocusPomodoro, pauseFocusPomodoro, resumeFocusPomodoro, startFocusPomodoro,
} from '../../focus/focusSession';
import { livePomodoroRemaining, pomodoroEndsAtMs } from '../../focus/pomodoroClock';
import { settleExpiredPomodoro } from '../../focus/pomodoroExpiry';
import type { PomodoroState } from '../../../types/dayrhythm';
import { seeded } from '../simulation/fixtures.test-helpers';

const MIN = 60_000;
const T0 = Date.parse('2026-04-20T05:00:00Z');
const IDLE: PomodoroState = {
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500,
  isRunning: false, completedCycles: 0, focusSession: null, endsAtMs: null,
};

function run(seed: number, steps: number) {
  const rnd = seeded(seed);
  let s = IDLE;
  let now = T0;
  let cycles = 0;
  /** Seconds the running session has really spent, and what it was asked to do. */
  let spentSec = 0;
  let anchorMs = 0;
  const check = (what: string) => {
    const at = `seed ${seed} ${what} ${JSON.stringify(s)}`;
    expect(s.isRunning, at).toBe(pomodoroEndsAtMs(s) !== null);
    expect(s.remainingSeconds, at).toBeGreaterThanOrEqual(0);
    expect(s.remainingSeconds, at).toBeLessThanOrEqual(s.totalSeconds);
    expect(s.completedCycles, at).toBe(cycles);
    if (s.focusSession) {
      expect(s.focusSession.elapsedMinutes, at).toBeLessThanOrEqual(s.focusSession.plannedMinutes);
      if (s.phase === 'focus') expect(s.isRunning, at).toBe(s.focusSession.phase === 'running');
      else expect(s.focusSession.phase, at).toBe('finished');
    }
  };
  for (let i = 0; i < steps; i++) {
    now += Math.floor(rnd() * 20 * MIN);
    const end = pomodoroEndsAtMs(s);
    if (end !== null && end <= now) {
      const wasFocus = s.phase === 'focus';
      const planned = s.focusSession?.plannedMinutes;
      const res = settleExpiredPomodoro(s, end, now);
      if (wasFocus) { cycles++; expect(res.next.focusSession?.elapsedMinutes).toBe(planned); }
      s = res.next;
      check('expire');
      continue;
    }
    const rem = livePomodoroRemaining(s, now);
    const open = s.focusSession && s.focusSession.phase !== 'finished';
    const pick = rnd();
    if (!open && s.phase === 'focus' && !s.isRunning) {
      const plannedMinutes = [1, 5, 25, 50, 240, 1440][Math.floor(rnd() * 6)];
      s = startFocusPomodoro(s, { title: 't', plannedMinutes, nowMs: now, block: { blockId: 'b', dateKey: '2026-04-20' } });
      spentSec = 0; anchorMs = now;
      check('start');
    } else if (pick < 0.35 && s.isRunning) {
      if (s.phase === 'focus') spentSec += (now - anchorMs) / 1000;
      s = pauseFocusPomodoro(s, rem, now);
      check('pause');
    } else if (pick < 0.7 && !s.isRunning) {
      s = resumeFocusPomodoro(s, s.remainingSeconds, now);
      anchorMs = now;
      check('resume');
    } else if (pick < 0.85) {
      s = extendFocusPomodoro(s, rem, 5, now);
      check('extend');
    } else if (open) {
      if (s.isRunning) spentSec += (now - anchorMs) / 1000;
      const res = completeFocusPomodoro(s, rem, 'partial', now);
      expect(Math.abs(res.writeBack!.result.actualMinutes - spentSec / 60), `seed ${seed} step ${i}`).toBeLessThanOrEqual(1);
      s = res.next;
      check('finish');
    }
  }
  return s;
}

describe('focus command simulation', () => {
  it('keeps credit, cycles and the clock honest over 200 random days', () => {
    for (let seed = 1; seed <= 200; seed++) run(seed, 150);
  });

  it('counts a late wake-up once, at the real end, however long the phone slept', () => {
    for (const hours of [0, 1, 8, 72]) {
      const s = startFocusPomodoro(IDLE, { title: 't', plannedMinutes: 25, nowMs: T0 });
      const res = settleExpiredPomodoro(s, s.endsAtMs!, s.endsAtMs! + hours * 60 * MIN);
      expect(res.next.completedCycles).toBe(1);
      expect(res.next.focusSession).toMatchObject({ phase: 'finished', elapsedMinutes: 25, endsAtMs: T0 + 25 * MIN });
      expect(res.next.phase).toBe(hours ? 'focus' : 'break');
    }
  });
});
