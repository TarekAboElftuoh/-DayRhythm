/** Wake-up and Suhoor ring by the "نوم وسحور واستيقاظ" setting (until answered by default), on the PC and on the phone. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LifeProfile, SoundRepeatSetting } from '../../../types/dayrhythm';
import { nativeRingPrefs, resolveAlertRepeatCount } from '../../../app/alertAudioPolicy';
import { buildExactAlarms } from '../../../app/buildExactAlarms';
import { input as alarmInput } from '../../../app/exactAlarmTestFixtures';
import { presentAudioAlert, type PresentAlertParams } from '../../../app/presentAudioAlert';
import { sanitizeLifeProfile } from '../../../app/sanitizers';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { liveDay } from './live.test-helpers';
import { CITIES, eventOn } from './world.test-helpers';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';

const TZ = 'Africa/Cairo';
const ISO = '2026-06-16';
const profileWith = (sleep_suhoor?: SoundRepeatSetting, patch: Partial<LifeProfile> = {}) => {
  const base = sanitizeLifeProfile({ currentTimeZone: TZ, currentLat: CITIES.cairo.lat, currentLng: CITIES.cairo.lng, ...patch });
  return sleep_suhoor === undefined ? base : sanitizeLifeProfile({ ...base, soundRepeats: { ...base.soundRepeats!, sleep_suhoor } });
};
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('on the PC', () => {
  it.each([[undefined, 'continuous'], [2, 2]] as const)('setting %s rings wake-up and Suhoor %s', (setting, rings) => {
    const count = (key: string) => resolveAlertRepeatCount(profileWith(setting), 'general', { occurrenceKey: key });
    for (const key of [`wake_${ISO}_290`, `suhoor_${ISO}_260`, `wake_core_${ISO}_600`]) expect(count(key), key).toBe(rings);
    for (const key of [`sleep_nap_wake_${ISO}_800`, `daytask_wake_${ISO}_600`, `habit_x_${ISO}_600`]) expect(count(key), key).toBe(1);
  });
});

describe('on the phone', () => {
  const alarms = (profile: LifeProfile) => {
    const day = liveDay({ iso: ISO, location: CITIES.cairo, timeZone: TZ, profile, fastingOverride: 'fasting' });
    vi.useFakeTimers({ now: zonedMinuteToEpochMs(ISO, 0, TZ) });
    return buildExactAlarms(alarmInput({
      activeTimeZone: TZ, todayCairoIso: ISO, lifeProfile: profile, dailyRhythmPlan: day.plan, prayers: day.prayers, habits: [], sunlightSessions: [],
      liveBlocks: calendarEventsToBlocks([eventOn(ISO, TZ, 'm', 900, 30)], ISO, TZ),
    }));
  };

  it.each([[undefined, 0], [2, 2]] as const)('setting %s gives wake-up and Suhoor %s rings, a meeting stays at 3', (setting, rings) => {
    for (const enableWakeAlarm of [true, false]) {
      const profile = profileWith(setting, { enableWakeAlarm });
      const prefs = new Map(nativeRingPrefs(profile.soundRepeats));
      const list = alarms(profile);
      const wake = list.filter((a) => /^(wake|suhoor)_/.test(a.id));
      expect(wake.length).toBeGreaterThan(0);
      for (const a of wake) expect(prefs.get(a.kind), a.id).toBe(rings);
      for (const a of list.filter((x) => /^(event|sleep)_/.test(x.id))) expect(prefs.get(a.kind), a.id).toBe(3);
    }
  });

  it('a wake-up relayed by the PC leaves the ring count of ordinary tasks alone', () => {
    const setRingPrefs = vi.fn();
    const triggerNativeAlarmEx = vi.fn();
    vi.stubGlobal('window', { DayRhythmNative: { setRingPrefs, triggerNativeAlarmEx }, dispatchEvent: () => true });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
    const nothing = () => {};
    presentAudioAlert({
      item: { id: 'a', emoji: '⏰', title: 'wake', sourceLabel: '', time12h: '', category: 'general', createdAtMs: 0, durationMs: 60_000, occurrenceKey: `wake_${ISO}_290` },
      sanctuary: { type: 'none', labelAr: '', vibrateOnly: false }, repeatCount: 'continuous', isRemoteSignal: true, lifeProfile: profileWith(),
      firebaseUser: null, authUser: null, effectiveUid: '', clientIdRef: { current: '' }, setActiveAudioAlert: nothing, setPersistentAlert: nothing,
      emitCrossDeviceSync: nothing, showToast: nothing,
    } as unknown as PresentAlertParams);
    expect(setRingPrefs).toHaveBeenCalledTimes(1);
    const [kind, count] = setRingPrefs.mock.calls[0];
    expect([kind === 'general', count]).toEqual([false, 0]);
    expect(JSON.parse(triggerNativeAlarmEx.mock.calls[0][0]).kind).toBe(kind);
  });

  it('a wake-up keeps its moment when the phone changes zone: Android exempts its kind, like an event', () => {
    const java = readFileSync('native/android-webkit/app/src/main/java/app/dayrhythm/mobile/ScheduleZone.java', 'utf8');
    const [wake] = alarms(profileWith()).filter((a) => a.id.startsWith('wake_'));
    expect(java).toContain(`"${wake.kind}".equals(kind)`);
  });
});
