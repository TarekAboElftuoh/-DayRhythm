import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { setClockOffsetMs, trueNowMs } from '../engines/trueClock';
import { closeNativeCard, readNativeBatterySnapshot, resolveMyDeviceId, stopNativeAlerts } from '../utils/deviceHelpers';
import { completeAlertItem } from './completeAlertItem';
import { presentAudioAlert } from './presentAudioAlert';
import {
  DEFAULT_CAPTURE_HOTKEY, MAX_QUICK_CAPTURE_CHARS, MED_EARLY_CONFIRM_EVENT, NATIVE_LAUNCH_ROUTES, NATIVE_LAUNCH_TASK_PREFIX, setHighRefreshHint,
  type WindowsHotkeyConfig, type WindowsPresenceEvent, type WindowsQuickCaptureAckMessage,
} from '../services/nativeBridgeTypes';

function makeAlert(overrides: Partial<PersistentAlertItem> = {}): PersistentAlertItem {
  return {
    id: 'occ_1',
    occurrenceKey: 'occ_1',
    emoji: '📅',
    title: 'اجتماع',
    description: 'تفاصيل',
    sourceLabel: 'التقويم',
    time12h: '10:00 ص',
    category: 'meeting_event',
    createdAtMs: 1_000_000,
    durationMs: 60_000,
    blockId: 'blk_1',
    taskId: 't_1',
    taskListId: 'tl_1',
    dayTaskId: 'dt_1',
    habitId: 'h_1',
    ...overrides,
  };
}

type MockWindow = EventTarget & {
  localStorage: {
    getItem: (k: string) => string | null;
    setItem: (k: string, v: string) => void;
    removeItem: (k: string) => void;
  };
  chrome?: { webview?: { postMessage: (m: string) => void } };
  DayRhythmNative?: Record<string, unknown>;
  __dayRhythmNativeBattery?: Record<string, unknown>;
};

describe('bridge contracts & P1-affected paths guard', () => {
  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'window');
  let mockWin: MockWindow;

  beforeEach(() => {
    const store = new Map<string, string>();
    const target = new EventTarget();
    mockWin = Object.assign(target, {
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
      },
    });
    Object.defineProperty(globalThis, 'window', { value: mockWin, configurable: true, writable: true });
  });

  afterEach(() => {
    setClockOffsetMs(0);
    if (originalDescriptor) {
      Object.defineProperty(globalThis, 'window', originalDescriptor);
    } else {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });

  it('sends full native-alert payload over Windows WebView2 bridge', () => {
    const postMessage = vi.fn();
    mockWin.chrome = { webview: { postMessage } };

    const setActiveAudioAlert = vi.fn();
    const setPersistentAlert = vi.fn();
    const emitCrossDeviceSync = vi.fn();
    const showToast = vi.fn();

    presentAudioAlert({
      item: makeAlert({ soundFamily: 'meeting' }),
      sanctuary: { type: 'none', labelAr: '', vibrateOnly: false },
      repeatCount: 2,
      lifeProfile: DEFAULT_LIFE_PROFILE,
      firebaseUser: null,
      authUser: null,
      effectiveUid: '',
      clientIdRef: { current: 'c1' },
      setActiveAudioAlert,
      setPersistentAlert,
      emitCrossDeviceSync,
      showToast,
    });

    expect(postMessage).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(String(postMessage.mock.calls[0][0])) as Record<string, unknown>;
    expect(payload).toMatchObject({
      type: 'native-alert',
      id: 'occ_1',
      occurrenceKey: 'occ_1',
      category: 'meeting_event',
      dayTaskId: 'dt_1',
      taskId: 't_1',
      taskListId: 'tl_1',
      blockId: 'blk_1',
      habitId: 'h_1',
      soundFamily: 'meeting',
      muted: false,
      snoozeMinutes: 5,
    });
  });

  it('calls Android triggerNativeAlarmEx and clamped setRingPrefs', () => {
    const triggerNativeAlarmEx = vi.fn();
    const setRingPrefs = vi.fn();
    mockWin.DayRhythmNative = { triggerNativeAlarmEx, setRingPrefs };

    presentAudioAlert({
      item: makeAlert({ category: 'prayer', soundFamily: 'prayer' }),
      sanctuary: { type: 'meeting', labelAr: 'اجتماع', vibrateOnly: false },
      repeatCount: 'continuous',
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, ringPauseSeconds: 10 },
      firebaseUser: null,
      authUser: null,
      effectiveUid: '',
      clientIdRef: { current: 'c1' },
      setActiveAudioAlert: vi.fn(),
      setPersistentAlert: vi.fn(),
      emitCrossDeviceSync: vi.fn(),
      showToast: vi.fn(),
    });

    expect(setRingPrefs).toHaveBeenCalledWith('prayer', 0, 6);
    expect(triggerNativeAlarmEx).toHaveBeenCalledTimes(1);
    const nativePayload = JSON.parse(String(triggerNativeAlarmEx.mock.calls[0][0])) as Record<string, unknown>;
    expect(nativePayload).toMatchObject({
      kind: 'prayer',
      continuous: true,
      alarmId: 'occ_1',
      occurrenceKey: 'occ_1',
      habitId: 'h_1',
      soundFamily: 'prayer',
      muted: false,
      dayTaskId: 'dt_1',
      taskId: 't_1',
      taskListId: 'tl_1',
      blockId: 'blk_1',
    });
  });

  it('closes native alerts by ref or falls back cleanly when dismissAlertByKey is absent', () => {
    const postMessage = vi.fn();
    const dismissAlertByKey = vi.fn();
    const stopNativeAlarmSound = vi.fn();
    const dismissActiveAlerts = vi.fn();
    const dismissAlarm = vi.fn();

    mockWin.chrome = { webview: { postMessage } };
    mockWin.DayRhythmNative = {
      dismissAlertByKey,
      stopNativeAlarmSound,
      dismissActiveAlerts,
      dismissAlarm,
    };

    expect(closeNativeCard('occ_9')).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(JSON.stringify({ type: 'stop-alert', ref: 'occ_9' }));
    expect(dismissAlertByKey).toHaveBeenCalledWith('occ_9');
    expect(stopNativeAlarmSound).not.toHaveBeenCalled();

    delete mockWin.DayRhythmNative.dismissAlertByKey;
    stopNativeAlerts('occ_10');
    expect(stopNativeAlarmSound).toHaveBeenCalledTimes(1);
    expect(dismissActiveAlerts).toHaveBeenCalledTimes(1);
    expect(dismissAlarm).not.toHaveBeenCalled();

    delete mockWin.DayRhythmNative.dismissActiveAlerts;
    stopNativeAlerts();
    expect(dismissAlarm).toHaveBeenCalledTimes(1);
  });

  it('reads native battery snapshot from DayRhythmNative or __dayRhythmNativeBattery fallback', () => {
    mockWin.DayRhythmNative = {
      getBatterySnapshotJson: () =>
        JSON.stringify({ levelPct: 87, charging: true, chargeTimeRemainingMin: 12, deviceLabel: 'OnePlus 12R' }),
    };
    expect(readNativeBatterySnapshot()).toEqual({
      levelPct: 87,
      charging: true,
      chargeTimeRemainingMin: 12,
      deviceLabel: 'OnePlus 12R',
    });

    delete mockWin.DayRhythmNative;
    mockWin.__dayRhythmNativeBattery = { levelPct: 42, charging: false };
    expect(readNativeBatterySnapshot()).toMatchObject({ levelPct: 42, charging: false, chargeTimeRemainingMin: -1 });
    expect(resolveMyDeviceId()).toBeTruthy();
  });

  it('routes completeAlertItem deterministically by owning entity id', () => {
    const deps = {
      logWater: vi.fn(), confirmMedication: vi.fn(), completeHabit: vi.fn(),
      completeDayTask: vi.fn(), completeBlock: vi.fn(),
    };
    completeAlertItem(makeAlert({ habitId: undefined, blockId: 'habit_h9' }), deps);
    expect(deps.completeHabit).toHaveBeenCalledWith('h9');
    completeAlertItem(makeAlert({
      id: 'med_m1_2026-04-10_1380', occurrenceKey: 'med_m1_2026-04-10_1380',
      habitId: undefined, medicationId: 'm1', medicationDoseTime24: '23:00',
    }), deps);
    expect(deps.confirmMedication).toHaveBeenCalledWith('m1', '23:00', '2026-04-10');
    completeAlertItem(makeAlert({ habitId: undefined, medicationId: undefined, dayTaskId: 'dt_7' }), deps);
    expect(deps.completeDayTask).toHaveBeenCalledWith('dt_7');
  });

  it('applies bounded NTP clock offsets and ignores extreme drifts in trueClock', () => {
    const before = Date.now();
    setClockOffsetMs(15_000);
    expect(trueNowMs() - before).toBeGreaterThanOrEqual(14_900);
    setClockOffsetMs(90 * 60_000);
    expect(trueNowMs() - Date.now()).toBeGreaterThanOrEqual(14_900);
  });

  it('forwards setHighRefreshHint when native bridge supports it and no-ops otherwise', () => {
    delete mockWin.DayRhythmNative;
    expect(() => setHighRefreshHint(true)).not.toThrow();
    const setHighRefreshHintMock = vi.fn();
    mockWin.DayRhythmNative = { setHighRefreshHint: setHighRefreshHintMock };
    setHighRefreshHint(true);
    setHighRefreshHint(false);
    expect(setHighRefreshHintMock).toHaveBeenNthCalledWith(1, true);
    expect(setHighRefreshHintMock).toHaveBeenNthCalledWith(2, false);
  });

  it('exposes Wave 2A0/2A0b contracts (capture limit, default hotkey, launch routes, early-dose event & ack)', () => {
    const cfg: WindowsHotkeyConfig = { capture: DEFAULT_CAPTURE_HOTKEY, water: '', focus: '', shieldSnooze: '' };
    const presence: WindowsPresenceEvent = { type: 'presence-state', state: 'idle', idleSinceMs: 1000, locked: false, presenting: false, timestampMs: 2000 };
    const ack: WindowsQuickCaptureAckMessage = { type: 'quick-capture-ack', actionId: 'abc' };
    expect([MAX_QUICK_CAPTURE_CHARS, cfg.capture, presence.state, ack.type, MED_EARLY_CONFIRM_EVENT, NATIVE_LAUNCH_TASK_PREFIX]).toEqual([200, 'Ctrl+Shift+Space', 'idle', 'quick-capture-ack', 'dayrhythm:med-early-confirm', 'open_task:']);
    expect([...NATIVE_LAUNCH_ROUTES]).toEqual(['water', 'focus', 'next_dose', 'chat', 'voice', 'add_task', 'open_habits', 'open_schedule']);
  });
});
