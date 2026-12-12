import { describe, expect, it } from 'vitest';
import type { PomodoroState } from '../../types/dayrhythm';
import type { WindowsPresenceEvent } from '../../types/rhythm/waveTwo';
import { completeFocusPomodoro, resumeFocusPomodoro, startFocusPomodoro } from './focusSession';
import {
  applyPresenceToPcFocus,
  formatIdleAwayDurationAr,
  parseWindowsPresenceEvent,
} from './focusIdlePresence';

const BASE_POMO: PomodoroState = {
  phase: 'focus',
  presetMinutes: 25,
  remainingSeconds: 1500,
  totalSeconds: 1500,
  isRunning: false,
  completedCycles: 0,
  focusSession: null,
};

function startPcFocus(startMs: number) {
  return startFocusPomodoro(BASE_POMO, {
    id: 'focus_pc_1',
    title: 'كتابة التقرير',
    plannedMinutes: 25,
    block: { blockId: 'blk_1', dateKey: '2026-12-12' },
    nowMs: startMs,
  });
}

describe('focusIdlePresence (2A2)', () => {
  it('validates WindowsPresenceEvent from object and JSON string, rejecting malformed input', () => {
    const raw: WindowsPresenceEvent = {
      type: 'presence-state',
      state: 'idle',
      idleSinceMs: 1_700_000_000_000,
      locked: false,
      presenting: false,
      timestampMs: 1_700_000_300_000,
    };
    expect(parseWindowsPresenceEvent(raw)).toEqual(raw);
    expect(parseWindowsPresenceEvent(JSON.stringify(raw))).toEqual(raw);
    expect(parseWindowsPresenceEvent({ type: 'other', state: 'idle' })).toBeNull();
    expect(parseWindowsPresenceEvent({ ...raw, state: 'sleeping' })).toBeNull();
    expect(parseWindowsPresenceEvent('{bad json')).toBeNull();
  });

  it('auto-pauses PC-started focus on idle, restores pre-detection idle drift, and excludes gap from elapsed/actual minutes', () => {
    const T0 = 1_700_000_000_000;
    const running = startPcFocus(T0);
    const pcIds = new Set([running.focusSession!.id]);

    // Active for 5 min (300s), then user goes idle at T0+5m; Windows reports idle at T0+10m.
    // Timer ticked down 10 min total -> currentRemainingSeconds = 900s (15m).
    const idleEvent: WindowsPresenceEvent = {
      type: 'presence-state',
      state: 'idle',
      idleSinceMs: T0 + 5 * 60_000,
      locked: false,
      presenting: false,
      timestampMs: T0 + 10 * 60_000,
    };

    const pausedRes = applyPresenceToPcFocus({
      pomodoro: running,
      currentRemainingSeconds: 900,
      event: idleEvent,
      pcStartedSessionIds: pcIds,
      activeGap: null,
      nowMs: T0 + 10 * 60_000,
    });

    expect(pausedRes.kind).toBe('pause');
    if (pausedRes.kind !== 'pause') return;
    expect(pausedRes.next.isRunning).toBe(false);
    expect(pausedRes.next.remainingSeconds).toBe(1200); // 5m idle drift restored (20m left)
    expect(pausedRes.next.focusSession?.phase).toBe('paused');
    expect(pausedRes.next.focusSession?.endsAtMs).toBeNull();
    expect(pausedRes.next.focusSession?.elapsedMinutes).toBe(5);
    expect(pausedRes.gap.gapStartMs).toBe(T0 + 5 * 60_000);
    expect(pausedRes.gap.excludedDriftSeconds).toBe(300);

    // Completing after 17 total minutes away still records only 5 active minutes!
    const done = completeFocusPomodoro(pausedRes.next, pausedRes.next.remainingSeconds, 'partial', T0 + 22 * 60_000);
    expect(done.next.focusSession?.elapsedMinutes).toBe(5);
    expect(done.writeBack?.result.actualMinutes).toBe(5);
  });

  it('ignores idle/locked events for focus sessions not started on PC (e.g. phone-synced)', () => {
    const T0 = 1_700_000_000_000;
    const phoneSession = startFocusPomodoro(BASE_POMO, {
      id: 'focus_android_99',
      title: 'مراجعة الهاتف',
      plannedMinutes: 25,
      nowMs: T0,
    });

    const lockEvent: WindowsPresenceEvent = {
      type: 'presence-state',
      state: 'locked',
      idleSinceMs: null,
      locked: true,
      presenting: false,
      timestampMs: T0 + 4 * 60_000,
    };

    const res = applyPresenceToPcFocus({
      pomodoro: phoneSession,
      currentRemainingSeconds: 1260,
      event: lockEvent,
      pcStartedSessionIds: new Set(['focus_pc_1']),
      activeGap: null,
      nowMs: T0 + 4 * 60_000,
    });

    expect(res.kind).toBe('noop');
  });

  it('preserves original gap start when locked follows idle, then emits calm return prompt on active', () => {
    const T0 = 1_700_000_000_000;
    const running = startPcFocus(T0);
    const pcIds = new Set([running.focusSession!.id]);

    const idlePause = applyPresenceToPcFocus({
      pomodoro: running,
      currentRemainingSeconds: 1080,
      event: {
        type: 'presence-state',
        state: 'idle',
        idleSinceMs: T0 + 4 * 60_000,
        locked: false,
        presenting: false,
        timestampMs: T0 + 7 * 60_000,
      },
      pcStartedSessionIds: pcIds,
      activeGap: null,
      nowMs: T0 + 7 * 60_000,
    });
    expect(idlePause.kind).toBe('pause');
    if (idlePause.kind !== 'pause') return;

    const lockedUpdate = applyPresenceToPcFocus({
      pomodoro: idlePause.next,
      currentRemainingSeconds: idlePause.next.remainingSeconds,
      event: {
        type: 'presence-state',
        state: 'locked',
        idleSinceMs: T0 + 9 * 60_000,
        locked: true,
        presenting: false,
        timestampMs: T0 + 9 * 60_000,
      },
      pcStartedSessionIds: pcIds,
      activeGap: idlePause.gap,
      nowMs: T0 + 9 * 60_000,
    });
    expect(lockedUpdate.kind).toBe('update_gap');
    if (lockedUpdate.kind !== 'update_gap') return;
    expect(lockedUpdate.gap.gapStartMs).toBe(T0 + 4 * 60_000);
    expect(lockedUpdate.gap.reason).toBe('locked');

    // User unlocks & returns at T0 + 16m (12 minutes away from T0 + 4m)
    const returned = applyPresenceToPcFocus({
      pomodoro: idlePause.next,
      currentRemainingSeconds: idlePause.next.remainingSeconds,
      event: {
        type: 'presence-state',
        state: 'active',
        idleSinceMs: null,
        locked: false,
        presenting: false,
        timestampMs: T0 + 16 * 60_000,
      },
      pcStartedSessionIds: pcIds,
      activeGap: lockedUpdate.gap,
      nowMs: T0 + 16 * 60_000,
    });
    expect(returned.kind).toBe('return');
    if (returned.kind !== 'return') return;
    expect(returned.prompt.awayMinutes).toBe(12);
    expect(returned.prompt.reason).toBe('locked');
    expect(returned.prompt.title).toBe('كتابة التقرير');

    // Resuming continues cleanly with excluded remaining time (1260s = 21m left, 4m elapsed)
    const resumed = resumeFocusPomodoro(idlePause.next, idlePause.next.remainingSeconds, T0 + 16 * 60_000);
    expect(resumed.isRunning).toBe(true);
    expect(resumed.remainingSeconds).toBe(1260);
    expect(resumed.focusSession?.elapsedMinutes).toBe(4);
  });

  it('does not pause during presenting (unlocked) and formats Arabic away labels cleanly', () => {
    const T0 = 1_700_000_000_000;
    const running = startPcFocus(T0);
    const res = applyPresenceToPcFocus({
      pomodoro: running,
      currentRemainingSeconds: 1300,
      event: {
        type: 'presence-state',
        state: 'presenting',
        idleSinceMs: null,
        locked: false,
        presenting: true,
        timestampMs: T0 + 200_000,
      },
      pcStartedSessionIds: new Set([running.focusSession!.id]),
      activeGap: null,
      nowMs: T0 + 200_000,
    });
    expect(res.kind).toBe('noop');

    expect(formatIdleAwayDurationAr(0)).toBe('أقل من دقيقة');
    expect(formatIdleAwayDurationAr(1)).toBe('دقيقة واحدة');
    expect(formatIdleAwayDurationAr(2)).toBe('دقيقتين');
    expect(formatIdleAwayDurationAr(12)).toBe('12 د');
  });
});
