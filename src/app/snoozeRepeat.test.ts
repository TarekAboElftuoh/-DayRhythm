// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { addDismissedKeys } from './alarmOccurrenceGuard';
import { cancelSnoozeTimersForTarget, snoozeTargetMap } from './alertSnoozeTimers';
import { useAudioAlerts } from './useAudioAlerts';

// The real alert and snooze hooks together: a mocked trigger hid that the repeat was dropped.
vi.mock('./presentAudioAlert', () => ({
  presentAudioAlert: (p: { item: PersistentAlertItem; setPersistentAlert: (item: PersistentAlertItem) => void }) =>
    p.setPersistentAlert(p.item),
}));

const KEY = 'med_m1_2026-12-31_600';
const emitCrossDeviceSync = vi.fn();
const showToast = vi.fn();

function useHarness() {
  const [persistentAlert, setPersistentAlert] = useState<PersistentAlertItem | null>(null);
  const [activeAudioAlert, setActiveAudioAlert] = useState<Parameters<typeof useAudioAlerts>[0]['activeAudioAlert']>(null);
  const alerts = useAudioAlerts({
    persistentAlert, setPersistentAlert, activeAudioAlert, setActiveAudioAlert, alarmRinging: false,
    activeSanctuary: { type: 'none', labelAr: '', vibrateOnly: false }, activeTimeZone: 'Africa/Cairo',
    lifeProfile: DEFAULT_LIFE_PROFILE, firebaseUser: null, authUser: null, clientIdRef: useRef('c'),
    acknowledgedBlockIdsRef: useRef(new Set<string>()), snoozeTimersRef: useRef<number[]>([]),
    setAlarmRinging: vi.fn(), setCompletedOverrides: vi.fn(), setSilentNotifications: vi.fn(),
    emitCrossDeviceSync, showToast,
  });
  return { ...alerts, persistentAlert };
}

function ringThenSnooze(options?: { localOnly?: boolean }) {
  const { result } = renderHook(useHarness);
  const ring = () => result.current.triggerTaskAlert('💊', 'medication', { medicationId: 'm1', occurrenceKey: KEY });
  act(() => { ring(); });
  const card = result.current.persistentAlert;
  expect(card?.occurrenceKey).toBe(KEY);
  if (card) act(() => result.current.handleSnoozeAlert(card, 5, options));
  expect(result.current.persistentAlert).toBeNull();
  return { result, ring };
}

const waitMin = (minutes: number) => act(() => { vi.advanceTimersByTime(minutes * 60_000); });

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T08:00:00Z'));
});
afterEach(() => {
  cleanup();
  snoozeTargetMap.clear();
  Reflect.deleteProperty(window, 'DayRhythmNative');
  vi.useRealTimers();
});

it.each([undefined, { localOnly: true }])('rings the same dose again after a snooze, every time (%o)', (options) => {
  const { result } = ringThenSnooze(options);
  for (let round = 0; round < 2; round += 1) {
    waitMin(4);
    expect(result.current.persistentAlert).toBeNull();
    waitMin(1);
    const again = result.current.persistentAlert;
    expect(again).toMatchObject({ occurrenceKey: KEY, medicationId: 'm1' });
    if (again) act(() => result.current.handleSnoozeAlert(again, 5, options));
  }
});

it('stays quiet when the dose was answered while snoozed', () => {
  const { result } = ringThenSnooze();
  addDismissedKeys([KEY]);
  waitMin(6);
  expect(result.current.persistentAlert).toBeNull();
});

it('still drops an ordinary duplicate ring of the same occurrence', () => {
  const { result, ring } = ringThenSnooze();
  act(() => { expect(ring()).toBe(false); });
  expect(result.current.persistentAlert).toBeNull();
});

it('hands the snooze to the phone, with no page timer beside it, and cancels it once answered', () => {
  const native = { snoozeAlert: vi.fn(), cancelSnoozedAlert: vi.fn() };
  Object.assign(window, { DayRhythmNative: native });
  const { result } = ringThenSnooze();
  expect(JSON.parse(native.snoozeAlert.mock.calls[0][0])).toMatchObject({
    occurrenceKey: KEY, alarmId: `repeat_${KEY}`, kind: 'medication', medicationId: 'm1', minutes: 5, muted: false,
  });
  waitMin(6);
  expect(result.current.persistentAlert).toBeNull();
  expect(cancelSnoozeTimersForTarget({ medicationId: 'm1' })).toEqual([KEY]);
  expect(native.cancelSnoozedAlert).toHaveBeenCalledWith(KEY);
});

it('keeps the page timer on an older APK without the snooze calls', () => {
  Object.assign(window, { DayRhythmNative: { dismissAlertByKey: vi.fn() } });
  const { result } = ringThenSnooze();
  waitMin(5);
  expect(result.current.persistentAlert?.occurrenceKey).toBe(KEY);
});
