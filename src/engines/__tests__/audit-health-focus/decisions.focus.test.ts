/** Failing-first tests for Track 2 Focus: Decisions #11, #12, and open focus bugs. */
import { describe, expect, it } from 'vitest';
import { completeFocusPomodoro, normalizeDailyCycles, startFocusPomodoro } from '../../focus/focusSession';
import { applyNativeFocusAction, parseNativeFocusAction } from '../../focus/focusNativeActions';
import { checkFocusSanctuaryConflict } from '../../focus/focusSanctuary';
import { loadSavedPomodoro, savePomodoroLocal } from '../../../app/pomodoroStorage';
import { dayOf } from '../simulation/fixtures.test-helpers';
import type { PomodoroState } from '../../../types/dayrhythm';

const MIN = 60_000;
const T0 = Date.parse('2026-04-10T10:00:00+02:00');
const IDLE: PomodoroState = {
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500,
  isRunning: false, completedCycles: 0, focusSession: null, endsAtMs: null,
};

describe('Decision #11: unified notification تم vs in-app إنهاء (>= 80% rule + actual elapsed minutes)', () => {
  it('credits actual elapsed minutes and counts NO cycle when finished below 80% (both native and in-app)', () => {
    const running = startFocusPomodoro(IDLE, { title: 'مذاكرة', plannedMinutes: 25, nowMs: T0 });
    // 10 min elapsed (40% < 80%), 15 min = 900s remaining
    const inApp = completeFocusPomodoro(running, 900, undefined, T0 + 10 * MIN, { todayIso: '2026-04-10' });
    expect(inApp.next.completedCycles).toBe(0);
    expect(inApp.next.focusSession?.outcome).toBe('partial');
    expect(inApp.next.focusSession?.elapsedMinutes).toBe(10);

    const nativeAction = parseNativeFocusAction({ action: 'focus_complete', actionId: 'a1', sessionId: running.focusSession!.id })!;
    const native = applyNativeFocusAction(running, nativeAction, 900, T0 + 10 * MIN);
    expect(native.next.completedCycles).toBe(0);
    expect(native.next.focusSession?.outcome).toBe('partial');
    expect(native.next.focusSession?.elapsedMinutes).toBe(10);
  });

  it('credits actual elapsed minutes and counts a full cycle when >= 80% completed (both native and in-app)', () => {
    const running = startFocusPomodoro(IDLE, { title: 'مذاكرة', plannedMinutes: 25, nowMs: T0 });
    // 20 min elapsed (80% >= 80%), 5 min = 300s remaining
    const inApp = completeFocusPomodoro(running, 300, undefined, T0 + 20 * MIN, { todayIso: '2026-04-10' });
    expect(inApp.next.completedCycles).toBe(1);
    expect(inApp.next.focusSession?.outcome).toBe('completed');
    expect(inApp.next.focusSession?.elapsedMinutes).toBe(20);

    const nativeAction = parseNativeFocusAction({ action: 'focus_complete', actionId: 'a2', sessionId: running.focusSession!.id })!;
    const native = applyNativeFocusAction(running, nativeAction, 300, T0 + 20 * MIN);
    expect(native.next.completedCycles).toBe(1);
    expect(native.next.focusSession?.outcome).toBe('completed');
    expect(native.next.focusSession?.elapsedMinutes).toBe(20);
  });
});

describe('Decision #12: daily cycle counter reset & optional long break (15m every 4 cycles)', () => {
  it('resets completedCycles on a new day', () => {
    const yesterday: PomodoroState = { ...IDLE, completedCycles: 3, cyclesDateKey: '2026-04-09' };
    const today = normalizeDailyCycles(yesterday, '2026-04-10');
    expect(today.completedCycles).toBe(0);
    expect(today.cyclesDateKey).toBe('2026-04-10');
  });

  it('transitions to 15-min long break on the 4th cycle when enabled, and 5-min otherwise', () => {
    const running3 = startFocusPomodoro({ ...IDLE, completedCycles: 3, cyclesDateKey: '2026-04-10' }, { title: 'عمل', plannedMinutes: 25, nowMs: T0 });
    const withLong = completeFocusPomodoro(running3, 0, 'completed', T0 + 25 * MIN, {
      transitionToBreak: true, todayIso: '2026-04-10', longBreakEnabled: true, longBreakMinutes: 15, longBreakEvery: 4,
    });
    expect(withLong.next.phase).toBe('break');
    expect(withLong.next.completedCycles).toBe(4);
    expect(withLong.next.totalSeconds).toBe(900);
    expect(withLong.next.remainingSeconds).toBe(900);

    const withoutLong = completeFocusPomodoro(running3, 0, 'completed', T0 + 25 * MIN, {
      transitionToBreak: true, todayIso: '2026-04-10', longBreakEnabled: false,
    });
    expect(withoutLong.next.totalSeconds).toBe(300);
  });
});

describe('Open focus bugs: free session history, +5 prayer check, signed-out reload, early tile tap guard', () => {
  it('keeps history (writeBack) for free focus sessions when elapsed > 0', () => {
    const running = startFocusPomodoro(IDLE, { title: 'تركيز حر', plannedMinutes: 25, nowMs: T0 });
    const done = completeFocusPomodoro(running, 0, 'completed', T0 + 25 * MIN, { todayIso: '2026-04-10' });
    expect(done.writeBack).not.toBeNull();
    expect(done.writeBack?.block.blockId).toContain('free');
    expect(done.writeBack?.result.actualMinutes).toBe(25);
  });

  it('detects prayer window collision when extending +5 minutes', () => {
    const { prayers, plan, profile } = dayOf('2026-04-10');
    const dhuhr = prayers.find((p) => p.id === 'dhuhr')!;
    // Currently 12 min left before Dhuhr (safe), extending +5 -> 17 min (collides with Dhuhr!)
    const startMin = dhuhr.adhanMinutes - 14;
    const before = checkFocusSanctuaryConflict({
      startMin, plannedMinutes: 12, dateKey: '2026-04-10', prayers, prayerProfile: profile,
      bedtimeMin: plan.bedtimeMin, wakeMin: plan.dayStartMin,
    });
    const afterExtend = checkFocusSanctuaryConflict({
      startMin, plannedMinutes: 17, dateKey: '2026-04-10', prayers, prayerProfile: profile,
      bedtimeMin: plan.bedtimeMin, wakeMin: plan.dayStartMin,
    });
    expect(before).toBeNull();
    expect(afterExtend?.kind).toBe('prayer');
  });

  it('preserves a running focus session across signed-out reload via localStorage', () => {
    const map = new Map<string, string>();
    const memStorage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
    const running = startFocusPomodoro(IDLE, { title: 'جلسة محلية', plannedMinutes: 25, nowMs: T0 });
    savePomodoroLocal(running, memStorage);
    const restored = loadSavedPomodoro(T0 + 5 * MIN, memStorage);
    expect(restored.isRunning).toBe(true);
    expect(restored.focusSession?.id).toBe(running.focusSession?.id);
    expect(restored.remainingSeconds).toBe(20 * 60);
  });

  it('guards against double-starting / clobbering a running session from an early Android focus tile tap', () => {
    const running = startFocusPomodoro(IDLE, { title: 'جلسة قائمة', plannedMinutes: 25, nowMs: T0 });
    // Stale focus_toggle tapped BEFORE the running session started (empty sessionId)
    const staleTap = parseNativeFocusAction({ action: 'focus_toggle', actionId: 'tile_1', sessionId: '', timestampMs: T0 - 5000 })!;
    const res = applyNativeFocusAction(running, staleTap, 1400, T0 + 2 * MIN);
    expect(res.matched).toBe(false);
    expect(res.next).toBe(running);
  });
});
