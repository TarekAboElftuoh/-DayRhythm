import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { computeDailySunlightSessions } from '../engines/sunlightEngine';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import { DEFAULT_TRAVEL_STATE } from '../utils/schemaMigration';
import { useAlertSnoozeHandler } from './useAlertSnoozeHandler';
import { cancelSnoozeTimersForTarget, snoozeTargetMap } from './alertSnoozeTimers';
import { useSunlightEffects, type UseSunlightEffectsParams } from './useSunlightEffects';

const { minuteRef } = vi.hoisted(() => {
  const minuteRef: { current: number | null } = { current: null };
  return { minuteRef };
});
vi.mock('react', async (importOriginal) => ({
  ...await importOriginal<typeof import('react')>(),
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void) => effect(),
  useRef: () => minuteRef,
}));

const card: PersistentAlertItem = {
  id: 'sunlight_start_noon_2026-12-10_0',
  occurrenceKey: 'sunlight_start_noon_2026-12-10_0',
  category: 'general', emoji: '☀️', title: 'شمس الظهر', sourceLabel: '', time12h: '',
  durationMs: 60_000, createdAtMs: 0,
};

function snoozes(onAfterSnooze?: (item: PersistentAlertItem) => boolean) {
  const setPersistentAlert = vi.fn();
  const triggerTaskAlert = vi.fn();
  const snoozeTimersRef: { current: number[] } = { current: [] };
  const { handleSnoozeAlert } = useAlertSnoozeHandler({
    lifeProfile: DEFAULT_LIFE_PROFILE, onAfterSnooze, snoozeTimersRef, triggerTaskAlert,
    setPersistentAlert, setActiveAudioAlert: vi.fn(), setAlarmRinging: vi.fn(),
    emitCrossDeviceSync: vi.fn(), showToast: vi.fn(),
  });
  return { handleSnoozeAlert, setPersistentAlert, triggerTaskAlert, snoozeTimersRef };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-10T09:00:00Z'));
  vi.stubGlobal('window', globalThis);
  minuteRef.current = null;
});

afterEach(() => {
  snoozeTargetMap.clear();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sunlight alert lifecycle', () => {
  it('fires each edge once on a cloudy browser session', () => {
    const session = computeDailySunlightSessions([], null, DEFAULT_SUNLIGHT_SETTINGS).find((s) => s.id === 'noon');
    expect(session).toBeDefined();
    if (!session) return;
    const triggerTaskAlert = vi.fn();
    const args: UseSunlightEffectsParams = {
      activeTimeZone: 'Africa/Cairo', nowTickMin: session.startMinutes,
      sunlightSettings: DEFAULT_SUNLIGHT_SETTINGS, sunlightSessions: [{ ...session, isCloudBlocked: true }],
      lowEnergyActive: false, travelState: DEFAULT_TRAVEL_STATE,
      activeSanctuary: { type: 'none', labelAr: '', vibrateOnly: false }, quietMode: 'normal',
      firedReminderKeysRef: { current: new Set() }, triggerTaskAlert,
    };
    for (const minute of [session.startMinutes, session.startMinutes, session.endMinutes, session.endMinutes]) {
      useSunlightEffects({ ...args, nowTickMin: minute });
    }
    expect(triggerTaskAlert).toHaveBeenCalledTimes(2);
    expect(triggerTaskAlert).toHaveBeenNthCalledWith(1, session.emoji, 'general', expect.objectContaining({
      occurrenceKey: card.occurrenceKey, soundFamily: 'noon_sun',
    }));
    expect(triggerTaskAlert).toHaveBeenNthCalledWith(2, session.emoji, 'general', expect.objectContaining({
      occurrenceKey: 'sunlight_end_noon_2026-12-10_0', soundFamily: 'sunlight_end',
    }));
  });

  it('closes an unanswered sunlight card and preserves the family on manual snooze', () => {
    const { handleSnoozeAlert, setPersistentAlert, triggerTaskAlert } = snoozes();
    handleSnoozeAlert(card, 5, { localOnly: true });
    expect(setPersistentAlert).toHaveBeenCalledWith(null);
    vi.advanceTimersByTime(10 * 60_000);
    expect(triggerTaskAlert).not.toHaveBeenCalled();
    handleSnoozeAlert(card, 5);
    vi.advanceTimersByTime(5 * 60_000);
    expect(triggerTaskAlert).toHaveBeenCalledTimes(1);
    expect(triggerTaskAlert).toHaveBeenCalledWith(card.emoji, 'general', expect.objectContaining({ soundFamily: 'noon_sun' }));
  });

  it('ignores a stale action and cancels a completed habit retry without affecting other retries', () => {
    const habit = { ...card, id: 'habit', occurrenceKey: undefined, habitId: 'h1' };
    const late = snoozes(() => true);
    late.handleSnoozeAlert(habit, 5, { localOnly: true });
    const current = snoozes();
    current.handleSnoozeAlert(habit, 5, { localOnly: true });
    current.handleSnoozeAlert({ ...habit, id: 'other', habitId: 'h2' }, 5);
    cancelSnoozeTimersForTarget({ habitId: 'h1' }, current.snoozeTimersRef);
    vi.advanceTimersByTime(5 * 60_000);
    expect(late.setPersistentAlert).not.toHaveBeenCalled();
    expect(late.triggerTaskAlert).not.toHaveBeenCalled();
    expect(current.triggerTaskAlert).toHaveBeenCalledTimes(1);
    expect(current.triggerTaskAlert).toHaveBeenCalledWith(card.emoji, 'general', expect.objectContaining({ habitId: 'h2' }));
  });
});
