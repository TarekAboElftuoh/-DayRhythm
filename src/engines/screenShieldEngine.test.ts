import { describe, expect, it } from 'vitest';
import {
  buildScreenShieldStages,
  buildScreenShieldSyncPayload,
  getActiveScreenShieldState,
  type ScreenShieldPrefs,
} from './screenShieldEngine';

const TZ = 'Africa/Cairo';
const BASE_PREFS: ScreenShieldPrefs = {
  enabled: true,
  pcGrayscale: false,
  snoozeUntilEpochMs: 0,
};

describe('screenShieldEngine', () => {
  it('builds 4 stages with exact frozen contract values for 23:00 -> 06:00', () => {
    // 2026-12-10 18:00 Cairo (UTC+2 -> 16:00Z)
    const nowMs = Date.UTC(2026, 11, 10, 16, 0, 0);
    const stages = buildScreenShieldStages({
      bedtimeMin: 23 * 60,
      wakeMin: 6 * 60,
      timeZone: TZ,
      nowMs,
    });

    expect(stages.map((s) => s.stage)).toEqual([1, 2, 3, 0]);
    expect(stages[0]).toMatchObject({ stage: 1, kelvin: 3400, brightnessPct: 30, grayscale: false, extraDim: false });
    expect(stages[1]).toMatchObject({ stage: 2, kelvin: 2200, brightnessPct: 25, grayscale: true, extraDim: false });
    expect(stages[2]).toMatchObject({ stage: 3, kelvin: 1650, brightnessPct: 10, grayscale: true, extraDim: true });
    expect(stages[3]).toMatchObject({ stage: 0, kelvin: 6500, brightnessPct: 100, grayscale: false, extraDim: false });

    // Stage 1 = 20:00 Cairo (18:00Z), Stage 2 = 21:30, Stage 3 = 22:30, Stage 0 = 06:00 next day
    expect(stages[0].startEpochMs).toBe(Date.UTC(2026, 11, 10, 18, 0, 0));
    expect(stages[1].startEpochMs).toBe(Date.UTC(2026, 11, 10, 19, 30, 0));
    expect(stages[2].startEpochMs).toBe(Date.UTC(2026, 11, 10, 20, 30, 0));
    expect(stages[3].startEpochMs).toBe(Date.UTC(2026, 11, 11, 4, 0, 0));
  });

  it('handles midnight rollover when now is 01:00 AM inside active sleep cycle', () => {
    // 2026-12-11 01:00 Cairo (2026-12-10 23:00Z)
    const nowMs = Date.UTC(2026, 11, 10, 23, 0, 0);
    const payload = buildScreenShieldSyncPayload(BASE_PREFS, {
      bedtimeMin: 23 * 60,
      wakeMin: 6 * 60,
      timeZone: TZ,
      nowMs,
    });
    const state = getActiveScreenShieldState(payload, nowMs);

    expect(state.isShieldWindow).toBe(true);
    expect(state.activeStage).toBe(3);
    expect(payload.stages[3].startEpochMs).toBe(Date.UTC(2026, 11, 11, 4, 0, 0));
  });

  it('handles post-midnight bedtime (00:30 -> 06:00) at 22:00 and 00:15', () => {
    // 22:00 Cairo on 2026-12-10 (20:00Z) -> Stage 1 is 21:30 Cairo (19:30Z)
    const lateEveningMs = Date.UTC(2026, 11, 10, 20, 0, 0);
    const eveningPayload = buildScreenShieldSyncPayload(BASE_PREFS, {
      bedtimeMin: 30,
      wakeMin: 6 * 60,
      timeZone: TZ,
      nowMs: lateEveningMs,
    });
    const eveningState = getActiveScreenShieldState(eveningPayload, lateEveningMs);
    expect(eveningState.isShieldWindow).toBe(true);
    expect(eveningState.activeStage).toBe(1);

    // 00:15 Cairo on 2026-12-11 (22:15Z) -> Stage 3 started at 00:00 Cairo
    const afterMidnightMs = Date.UTC(2026, 11, 10, 22, 15, 0);
    const nightPayload = buildScreenShieldSyncPayload(BASE_PREFS, {
      bedtimeMin: 30,
      wakeMin: 6 * 60,
      timeZone: TZ,
      nowMs: afterMidnightMs,
    });
    const nightState = getActiveScreenShieldState(nightPayload, afterMidnightMs);
    expect(nightState.isShieldWindow).toBe(true);
    expect(nightState.activeStage).toBe(3);
  });

  it('respects snoozeUntilEpochMs during shield window and resets when disabled', () => {
    const nowMs = Date.UTC(2026, 11, 10, 19, 45, 0); // 21:45 Cairo -> stage 2
    const snoozed = buildScreenShieldSyncPayload(
      { ...BASE_PREFS, snoozeUntilEpochMs: nowMs + 60 * 60_000 },
      { bedtimeMin: 23 * 60, wakeMin: 6 * 60, timeZone: TZ, nowMs }
    );
    const snoozedState = getActiveScreenShieldState(snoozed, nowMs);
    expect(snoozedState.isShieldWindow).toBe(true);
    expect(snoozedState.isSnoozed).toBe(true);
    expect(snoozedState.scheduledStage).toBe(2);
    expect(snoozedState.activeStage).toBe(0);

    const disabled = buildScreenShieldSyncPayload(
      { ...BASE_PREFS, enabled: false },
      { bedtimeMin: 23 * 60, wakeMin: 6 * 60, timeZone: TZ, nowMs }
    );
    expect(getActiveScreenShieldState(disabled, nowMs).isShieldWindow).toBe(false);
    expect(getActiveScreenShieldState(disabled, nowMs).activeStage).toBe(0);
  });
});
