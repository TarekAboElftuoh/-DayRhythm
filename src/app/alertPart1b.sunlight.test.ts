import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { resolveAlertRepeatCount } from './alertAudioPolicy';
import { lockStartedSunlightSessions, sunlightOccurrenceKey } from './sunlightKeys';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { checkSolarReminders } from './reminderCheckers/prayerSolarCheckers';
import type { UseRemindersEffectParams } from './reminderCheckers/types';

describe('sunlight dedupe', () => {
  const session = (startMinutes: number) =>
    ({
      id: 'morning', enabled: true, startMinutes, endMinutes: startMinutes + 20, durationMinutes: 20,
      leadMinutes: 2, windowEndMinutes: 480,
    }) as unknown as ComputedSunlightSession;
  const lock = (startMinutes: number, nowMin: number, offset = 0) =>
    lockStartedSunlightSessions([session(startMinutes)], {
      dateIso: '2026-01-01', nowMin, offsets: { morning: offset }, settings: DEFAULT_SUNLIGHT_SETTINGS, anchors: [360], canLock: true,
    })[0];

  it('locks times once started, keeping one key unless the user snoozes', () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    expect(lock(375, 370).startMinutes).toBe(375);
    expect(mem.size).toBe(0); // nothing is persisted before the start
    expect(lock(378, 380).startMinutes).toBe(378);
    const drifted = lock(390, 385);
    expect([drifted.startMinutes, drifted.endMinutes]).toEqual([378, 398]);
    expect(sunlightOccurrenceKey('end', drifted, '2026-01-01')).toBe('sunlight_end_morning_2026-01-01_0');
    const snoozed = lock(395, 385, 5);
    expect(snoozed.endMinutes).toBe(403);
    expect(sunlightOccurrenceKey('end', snoozed, '2026-01-01')).toBe('sunlight_end_morning_2026-01-01_5');
  });

  it('rings sunlight alerts once', () => {
    const profile = { ...DEFAULT_LIFE_PROFILE, soundRepeats: { ...DEFAULT_LIFE_PROFILE.soundRepeats!, general: 3 as const, walk_health: 3 as const } };
    expect(resolveAlertRepeatCount(profile, 'general', { occurrenceKey: 'sunlight_end_noon_2026-01-01_0' })).toBe(1);
    expect(resolveAlertRepeatCount(profile, 'general', { soundFamily: 'sunrise' })).toBe(1);
    expect(resolveAlertRepeatCount(profile, 'walk_health', { occurrenceKey: 'habit_h_2026-01-01_1', soundFamily: 'noon_sun' })).toBe(3);
    expect(resolveAlertRepeatCount(profile, 'general', { occurrenceKey: 'daytask_d_2026-01-01_1' })).toBe(3);
  });

  it('drops standalone red-sun and sunset alerts while the Red Sun session is on', () => {
    const fired = (enabled: boolean) => {
      const triggerTaskAlert = vi.fn(() => true);
      checkSolarReminders(
        {
          includePrayerAnchors: true, lowEnergyActive: false, sunlightEnabled: true, sunWindowSessions: [{ id: 'evening', enabled }],
          prayers: [{ id: 'maghrib', adhanMinutes: 1080, redSunMinutes: 1074 }], firedReminderKeysRef: { current: new Set() }, triggerTaskAlert,
        } as unknown as UseRemindersEffectParams,
        { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true }
      );
      return triggerTaskAlert.mock.calls.length;
    };
    expect(fired(true)).toBe(0);
    expect(fired(false)).toBe(2);
  });
});
