/** Focus rules around blocks, prayer, breaks and a second device. */
import { describe, expect, it } from 'vitest';
import {
  completeFocusPomodoro, extendFocusPomodoro, pauseFocusPomodoro, resumeFocusPomodoro, startFocusPomodoro, updateFinishedFocusOutcome,
} from '../../focus/focusSession';
import { closeOpenFocus, remainingAtSanctuaryStart, resumeShortened } from '../../focus/focusTransitions';
import { applyFocusBlockWriteBack, liveFocusSessionSnapshot } from '../../focus/focusNativeActions';
import { checkFocusSanctuaryConflict, sanctuaryMinutesIn } from '../../focus/focusSanctuary';
import { settleExpiredPomodoro } from '../../focus/pomodoroExpiry';
import { resolveCapsuleFocus } from '../../../capsule/capsuleFocus';
import { mergeSyncedPomodoro, profileWaveOneFields } from '../../../utils/waveOneSyncFields';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import type { PomodoroState } from '../../../types/dayrhythm';
import { dayOf } from '../simulation/fixtures.test-helpers';

const MIN = 60_000;
const T0 = Date.parse('2026-04-20T08:00:00Z');
const block = { blockId: 'b', dateKey: '2026-04-20' };
const IDLE: PomodoroState = {
  phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500,
  isRunning: false, completedCycles: 0, focusSession: null, endsAtMs: null,
};
const start = (plannedMinutes: number, nowMs = T0, prev = IDLE) => startFocusPomodoro(prev, { title: 't', plannedMinutes, block, nowMs });

describe('focus rules', () => {
  it('the capsule shows the real minute for the whole session', () => {
    const s = start(25);
    for (let m = 0; m <= 25; m++) {
      const now = T0 + m * MIN;
      const snap = liveFocusSessionSnapshot(s, (25 - m) * 60);
      expect(resolveCapsuleFocus(snap, now)?.elapsedMinutes, `${m}`).toBe(m);
    }
    const paused = pauseFocusPomodoro(s, 15 * 60, T0 + 10 * MIN);
    expect(resolveCapsuleFocus(paused.focusSession, T0 + 90 * MIN)?.elapsedMinutes).toBe(10);
  });

  it('shortening a paused session keeps its identity and its minutes', () => {
    const paused = pauseFocusPomodoro(start(50), 20 * 60, T0 + 30 * MIN);
    const short = resumeShortened(paused, 12, T0 + 40 * MIN);
    expect(short.focusSession).toMatchObject({ id: paused.focusSession!.id, plannedMinutes: 42, elapsedMinutes: 30, phase: 'running' });
    const done = settleExpiredPomodoro(short, short.endsAtMs!, short.endsAtMs!);
    expect(done.endedAtMs).toBe(T0 + 52 * MIN);
    expect(done.writeBack?.result.actualMinutes).toBe(42);
    expect(resumeShortened(start(25), 5, T0)).toMatchObject({ remainingSeconds: 1500 });
  });

  it('a paused session is credited before another replaces it; an empty one leaves no result', () => {
    const paused = pauseFocusPomodoro(start(50), 20 * 60, T0 + 30 * MIN);
    expect(closeOpenFocus(paused, paused.remainingSeconds, T0 + 60 * MIN)?.result).toMatchObject({ actualMinutes: 30, outcome: 'partial' });
    expect(closeOpenFocus(pauseFocusPomodoro(start(50), 3000, T0), 3000, T0)).toBeNull();
    expect(closeOpenFocus(settleExpiredPomodoro(start(25), T0 + 25 * MIN, T0 + 25 * MIN).next, 300, T0)).toBeNull();
  });

  it('sessions on one block add up, and changing an outcome never double counts', () => {
    let profile = DEFAULT_LIFE_PROFILE;
    let state = IDLE;
    let now = T0;
    for (const minutes of [25, 5, 50]) {
      state = start(minutes, now, state);
      now += minutes * MIN;
      const done = completeFocusPomodoro(state, 0, 'completed', now);
      profile = applyFocusBlockWriteBack(profile, block, done.writeBack!.result);
      for (const outcome of ['partial', 'completed'] as const) {
        const changed = updateFinishedFocusOutcome(done.next, outcome, now += 1000);
        profile = applyFocusBlockWriteBack(profile, block, changed.writeBack!.result);
      }
      state = done.next;
    }
    const saved = profile.focusBlockResults!['2026-04-20:b'];
    expect(saved).toMatchObject({ actualMinutes: 80, earlierMinutes: 30, outcome: 'completed' });
    expect(profileWaveOneFields({ focusBlockResults: profile.focusBlockResults }).focusBlockResults!['2026-04-20:b']).toEqual(saved);
  });

  it('the cycle count follows the chosen outcome', () => {
    const done = completeFocusPomodoro(start(25), 600, 'partial', T0 + 15 * MIN).next;
    const yes = updateFinishedFocusOutcome(done, 'completed', T0 + 16 * MIN).next;
    expect(yes.completedCycles).toBe(1);
    expect(updateFinishedFocusOutcome(yes, 'completed', T0 + 17 * MIN).next.completedCycles).toBe(1);
    expect(updateFinishedFocusOutcome(yes, 'abandoned', T0 + 17 * MIN).next.completedCycles).toBe(0);
  });

  it('finishing a long block early gives the next free session its preset length', () => {
    const done = completeFocusPomodoro(start(90), 4000, 'partial', T0 + 20 * MIN).next;
    expect(done.totalSeconds).toBe(1500);
    expect(resumeFocusPomodoro(done, done.remainingSeconds, T0 + 30 * MIN).focusSession?.plannedMinutes).toBe(25);
    const lateFinish = completeFocusPomodoro(settleExpiredPomodoro(start(25), T0 + 25 * MIN, T0 + 25 * MIN).next, 200, 'partial', T0 + 27 * MIN).next;
    expect(lateFinish.totalSeconds).toBe(1500);
  });

  it('every action reaches a device whose clock runs a minute ahead', () => {
    const running = resumeFocusPomodoro(pauseFocusPomodoro(start(25), 1200, T0 + 5 * MIN), 1200, T0 + 6 * MIN);
    const behind = T0 + 5.5 * MIN;
    expect(mergeSyncedPomodoro(running, pauseFocusPomodoro(running, 1100, behind))?.isRunning).toBe(false);
    expect(mergeSyncedPomodoro(running, extendFocusPomodoro(running, 1100, 5, behind))?.totalSeconds).toBe(1800);
    expect(mergeSyncedPomodoro(running, completeFocusPomodoro(running, 1100, 'partial', behind).next)?.focusSession?.phase).toBe('finished');
    const onBreak = settleExpiredPomodoro(start(25), T0 + 25 * MIN, T0 + 25 * MIN).next;
    expect(mergeSyncedPomodoro(onBreak, extendFocusPomodoro(onBreak, 200, 5, T0 + 26 * MIN))?.totalSeconds).toBe(600);
  });

  it('a phone that slept through the adhan never credits the prayer', () => {
    const { prayers, profile, plan } = dayOf('2026-04-20');
    const dhuhr = prayers.find((x) => x.id === 'dhuhr')!.adhanMinutes;
    const ctx = { dateKey: '2026-04-20', prayers, prayerProfile: profile, bedtimeMin: plan.bedtimeMin, wakeMin: plan.dayStartMin };
    const s = start(45);
    // Started 25 minutes before Dhuhr, reported 8 minutes into it.
    const nowMs = T0 + 33 * MIN;
    const rem = remainingAtSanctuaryStart(s, 12 * 60, { ...ctx, nowMs, nowMin: dhuhr + 8 });
    expect(pauseFocusPomodoro(s, rem, nowMs).focusSession?.elapsedMinutes).toBe(25);
    expect(remainingAtSanctuaryStart(s, 12 * 60, { ...ctx, nowMs, nowMin: dhuhr })).toBe(12 * 60);
    const fresh = resumeFocusPomodoro(pauseFocusPomodoro(s, 600, nowMs), 600, nowMs);
    expect(remainingAtSanctuaryStart(fresh, 590, { ...ctx, nowMs: nowMs + 10_000, nowMin: dhuhr + 8 })).toBe(600);
  });

  it('sleep that began last evening is measured from bedtime, and an ended silence no longer blocks', () => {
    const { prayers, profile } = dayOf('2026-04-20');
    const night = { dateKey: '2026-04-20', prayers: [], prayerProfile: profile, bedtimeMin: 1380, wakeMin: 270 };
    expect(sanctuaryMinutesIn({ ...night, nowMin: 60 })).toBe(120);
    expect(sanctuaryMinutesIn({ ...night, nowMin: 1410 })).toBe(30);
    expect(sanctuaryMinutesIn({ ...night, nowMin: 600 })).toBe(0);
    const ask = { ...night, prayers, startMin: 1410, plannedMinutes: 25 };
    expect(checkFocusSanctuaryConflict(ask)?.kind).toBe('sleep');
    expect(checkFocusSanctuaryConflict({ ...ask, ignoreCurrent: true })).toBeNull();
    const dhuhr = prayers.find((x) => x.id === 'dhuhr')!.adhanMinutes;
    expect(checkFocusSanctuaryConflict({ ...ask, startMin: dhuhr - 10, ignoreCurrent: true })?.shortenedMinutes).toBe(10);
  });
});
