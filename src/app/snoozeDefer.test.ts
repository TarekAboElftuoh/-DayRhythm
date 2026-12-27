import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ defer: vi.fn(), ready: vi.fn(() => true), waiting: vi.fn(() => false) }));
vi.mock('react', async (original) => ({ ...(await original<object>()), useCallback: (fn: unknown) => fn, useEffect: () => {} }));
vi.mock('./todayDefer', () => ({ deferItemToday: m.defer, isTodayDeferReady: m.ready, isDeferWaitingForCalendar: m.waiting }));
vi.mock('../engines/audioEngine', async (original) => ({ ...(await original<object>()), stopContinuousAlert: vi.fn() }));
vi.mock('../engines/hapticsEngine', () => ({ triggerHapticWaveform: vi.fn() }));
vi.mock('../services/hapticBridge', () => ({ cancelVibration: vi.fn() }));
vi.mock('../utils/deviceHelpers', () => ({ stopNativeAlerts: vi.fn(), closeNativeCard: vi.fn() }));

import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { useAlertSnoozeHandler } from './useAlertSnoozeHandler';
import { persistQuickAction } from './androidQuickActionHelpers';
import type { UseAndroidQuickActionsEffectParams } from './useAndroidQuickActionsEffect';

const KEY = 'dr.deferredBlockStarts.v1';
const alert = { id: 'a1', title: 'ورد', category: 'general', habitId: 'h1' } as PersistentAlertItem;
const params = {} as UseAndroidQuickActionsEffectParams;
let store: Map<string, string>;

beforeEach(() => {
  vi.clearAllMocks();
  m.ready.mockReturnValue(true);
  m.waiting.mockReturnValue(false);
  store = new Map();
  vi.stubGlobal('window', { setTimeout: vi.fn(() => 7), clearTimeout: vi.fn() });
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
});
afterEach(() => vi.unstubAllGlobals());

function snooze(item: PersistentAlertItem, options?: { localOnly?: boolean }) {
  const showToast = vi.fn();
  const { handleSnoozeAlert } = useAlertSnoozeHandler({
    lifeProfile: DEFAULT_LIFE_PROFILE, setActiveAudioAlert: vi.fn(), setPersistentAlert: vi.fn(), setAlarmRinging: vi.fn(),
    emitCrossDeviceSync: vi.fn(), snoozeTimersRef: { current: [] }, triggerTaskAlert: vi.fn(), showToast,
  });
  handleSnoozeAlert(item, 10, options);
  return showToast;
}

describe('snoozing an alert', () => {
  it('moves the item and sets no second repeat beside its new alarm', () => {
    m.defer.mockReturnValue({ startMin: 740, afterPrayerAr: 'الظهر' });
    const toast = snooze(alert);
    expect(m.defer).toHaveBeenCalledWith(alert, 10);
    expect(window.setTimeout).not.toHaveBeenCalled();
    expect(toast.mock.calls[0][0]).toContain('ما بعد صلاة الظهر');
  });

  it('still repeats when the item cannot move', () => {
    m.defer.mockReturnValue(null);
    snooze(alert);
    expect(window.setTimeout).toHaveBeenCalledTimes(1);
  });

  it('never moves an item because nobody answered, or for a test alert', () => {
    snooze(alert, { localOnly: true });
    snooze({ ...alert, isTest: true } as PersistentAlertItem);
    expect(m.defer).not.toHaveBeenCalled();
  });
});

describe('phone snooze', () => {
  const row = { kind: 'snooze_dismiss', actionId: 'x', habitId: 'h1', timestampMs: 5, deferMinutes: '15' };

  it('moves the item by the tapped minutes, counted from the tap', async () => {
    expect(await persistQuickAction(row, params)).toBe(true);
    expect(m.defer).toHaveBeenCalledWith(row, 15, 5);
  });
  it('waits in the queue until the app can move it', async () => {
    m.ready.mockReturnValue(false);
    expect(await persistQuickAction(row, params)).toBe(false);
  });
  it('stays queued while the calendar of a snoozed event is still loading', async () => {
    m.waiting.mockReturnValue(true);
    expect(await persistQuickAction(row, params)).toBe(false);
    expect(m.waiting).toHaveBeenCalledWith(row, 5 + 15 * 60_000);
    expect(m.defer).not.toHaveBeenCalled();
  });
  it('is only acknowledged when an older APK sends no minutes', async () => {
    expect(await persistQuickAction({ ...row, deferMinutes: undefined }, params)).toBe(true);
    expect(m.defer).not.toHaveBeenCalled();
  });
});

describe('deferred event start', () => {
  const today = new Date().toISOString().slice(0, 10);
  const load = async () => { vi.resetModules(); return import('./localBlockMovesStore'); };

  it('survives a reload, and drops old days', async () => {
    store.set(KEY, JSON.stringify({ '2020-01-01|old': 5 }));
    (await load()).setDeferredBlockStart(`${today}|e1`, 615);
    expect(JSON.parse(store.get(KEY)!)).toEqual({ [`${today}|e1`]: 615 });
    expect((await load()).localBlockMovesSnapshot().starts).toEqual({ [`${today}|e1`]: 615 });
  });

  it('is forgotten once the user drags the event elsewhere', async () => {
    const s = await load();
    s.setDeferredBlockStart(`${today}|e1`, 615);
    s.setAutoPlacedBlockStarts((prev) => ({ ...prev, [`${today}|e1`]: 700 }));
    expect(JSON.parse(store.get(KEY)!)).toEqual({});
    expect(s.localBlockMovesSnapshot().starts[`${today}|e1`]).toBe(700);
  });
});
