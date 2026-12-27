import { describe, expect, it, vi } from 'vitest';
import type { FocusSession } from '../types/dayrhythm';
import type { AndroidLiveStatusFocusFields, WindowsCapsuleFocusFields } from '../services/nativeBridgeTypes';
import { buildAndroidLiveStatusPayload, buildLiveStatusDedupKey } from './liveStatusPayload';
import { buildWindowsCapsuleStatePayload } from '../components/pip/capsuleStatePayload';
import { persistQuickAction, type UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';
import { NATIVE_FOCUS_ACTION_EVENT } from '../engines/focus/focusNativeActions';

const RUNNING_SESSION: FocusSession = {
  id: 'focus_42',
  block: { blockId: 'daytask_7', dateKey: '2026-12-12' },
  title: 'كتابة التقرير',
  plannedMinutes: 25,
  elapsedMinutes: 8,
  startedAtMs: 1_000_000,
  updatedAtMs: 1_480_000,
  endsAtMs: 2_500_000,
  phase: 'running',
};

const PAUSED_SESSION: FocusSession = {
  ...RUNNING_SESSION,
  phase: 'paused',
  endsAtMs: null,
  updatedAtMs: 1_500_000,
};

function baseLiveStatusInput(focusSession: FocusSession | null) {
  return {
    emoji: '📅',
    title: 'كتابة التقرير',
    countdown: '17:00',
    statusLabel: 'الآن',
    kind: 'task',
    targetEpochMs: 2_500_000,
    liveAlertsEnabled: true,
    liveAlertsLeadMinutes: 15,
    liveAlertsAlwaysOn: false,
    liveAlertsShowCharging: true,
    persistentCountdownNotif: true,
    description: '',
    clockLabel: '10:00 ص',
    nextUpSummary: '',
    hydrationProgress: '',
    scheduleEmoji: '📅',
    scheduleTitle: '',
    scheduleStatusLabel: '',
    scheduleDescription: '',
    scheduleClockLabel: '',
    scheduleTargetEpochMs: 0,
    scheduleNextUpSummary: '',
    focusSession,
  };
}

describe('1A3 live-status & desktop-capsule focus payload builders', () => {
  it('builds Android live-status payload matching 1A0 contract and dedup key updates on focus changes', () => {
    const runningPayload = buildAndroidLiveStatusPayload(baseLiveStatusInput(RUNNING_SESSION));
    const contractCheck: AndroidLiveStatusFocusFields = runningPayload;
    expect(contractCheck.focusSession).toEqual(RUNNING_SESSION);
    expect(runningPayload.focusActions).toEqual([
      { action: 'focus_pause', actionId: 'focus_42:focus_pause', sessionId: 'focus_42' },
      { action: 'focus_extend_5', actionId: 'focus_42:focus_extend_5', sessionId: 'focus_42' },
      { action: 'focus_complete', actionId: 'focus_42:focus_complete', sessionId: 'focus_42' },
    ]);

    const pausedPayload = buildAndroidLiveStatusPayload(baseLiveStatusInput(PAUSED_SESSION));
    expect(pausedPayload.focusActions[0]?.action).toBe('focus_resume');
    expect(buildLiveStatusDedupKey(runningPayload)).not.toBe(buildLiveStatusDedupKey(pausedPayload));

    const idlePayload = buildAndroidLiveStatusPayload(baseLiveStatusInput(null));
    expect(idlePayload.focusSession).toBeNull();
    expect(idlePayload.focusActions).toEqual([]);
  });

  it('builds Windows capsule-state payload matching 1A0 contract with focus session and actions', () => {
    const payload = buildWindowsCapsuleStatePayload({
      nextEmoji: '📅',
      nextTitle: 'كتابة التقرير',
      statusLabel: 'الآن',
      sourceKind: 'task',
      countdownText: '17:00',
      isNow: true,
      isUrgent: false,
      targetEpochMs: 2_500_000,
      durationSeconds: 1500,
      showPhoneChargingBadge: false,
      prefs: { orientation: 'horizontal', size: 'md', soundKey: 'default' },
      upcomingQueue: [],
      focusSession: RUNNING_SESSION,
      desktopVolume: 0.7,
      nowMs: 1_480_000,
    });

    const contractCheck: WindowsCapsuleFocusFields = payload;
    expect(contractCheck.type).toBe('capsule-state');
    expect(contractCheck.focusSession).toEqual(RUNNING_SESSION);
    expect(payload.focusActions.map((a) => a.action)).toEqual([
      'focus_pause',
      'focus_extend_5',
      'focus_complete',
    ]);

    const idlePayload = buildWindowsCapsuleStatePayload({
      nextEmoji: '📅',
      nextTitle: 'كتابة التقرير',
      statusLabel: 'الآن',
      sourceKind: 'task',
      countdownText: '17:00',
      isNow: false,
      isUrgent: false,
      targetEpochMs: 0,
      durationSeconds: 0,
      showPhoneChargingBadge: false,
      prefs: { orientation: 'horizontal', size: 'md', soundKey: 'default' },
      upcomingQueue: [],
      focusSession: null,
      desktopVolume: 0.7,
      nowMs: 1_480_000,
    });
    expect(idlePayload.focusSession).toBeNull();
    expect(idlePayload.focusActions).toEqual([]);
  });

  it('dispatches inbound Android focus quick action from persistQuickAction', async () => {
    const target = new EventTarget();
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'window');
    Object.defineProperty(globalThis, 'window', { value: target, configurable: true, writable: true });

    const received: unknown[] = [];
    const listener = (ev: Event) => received.push((ev as CustomEvent<unknown>).detail);
    target.addEventListener(NATIVE_FOCUS_ACTION_EVENT, listener);

    try {
      const ok = await persistQuickAction(
        { kind: 'focus_extend_5', actionId: 'act_55', sessionId: 'focus_42' },
        { activeTimeZone: 'Africa/Cairo', handleLogWaterCup: vi.fn() } as unknown as UseAndroidQuickActionsEffectParams
      );
      expect(ok).toBe(true);
      expect(received).toEqual([{ action: 'focus_extend_5', actionId: 'act_55', sessionId: 'focus_42' }]);
    } finally {
      target.removeEventListener(NATIVE_FOCUS_ACTION_EVENT, listener);
      if (origDesc) Object.defineProperty(globalThis, 'window', origDesc);
      else Reflect.deleteProperty(globalThis, 'window');
    }
  });
});
