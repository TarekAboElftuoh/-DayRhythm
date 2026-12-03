import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';

vi.mock('../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1, 0, 0, 0) }));
vi.mock('../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));
vi.mock('../utils/appHelpers', () => ({ extractTaskTimeMinutesForToday: () => null }));

import { addDismissedKeys, isOccurrenceDismissed } from './alarmOccurrenceGuard';
import { isAlertSoundMuted, resolveAlertRepeatCount, shouldAutoSnooze } from './alertAudioPolicy';
import { lockStartedSunlightSessions, sunlightOccurrenceKey } from './sunlightKeys';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { isBlockAlert } from './alertMatch';
import { handleSanctuaryAlert } from './handleSanctuaryAlert';
import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { checkHabitReminders, checkLiveBlockReminders, checkTaskReminders } from './reminderCheckers/blockTaskHabitCheckers';
import { checkMedicationReminders, checkWaterReminders } from './reminderCheckers/hydrationMedCheckers';
import { checkPrayerReminders, checkSolarReminders, checkWakeReminder } from './reminderCheckers/prayerSolarCheckers';
import { checkNapReminder, checkSleepReminder } from './reminderCheckers/sleepSuhoorCheckers';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './reminderCheckers/types';
import { classifyTaskSound } from '../engines/audio/sanctuary';
import { resolveActiveSanctuary } from './useActiveSanctuary';
import { resolveHabitSoundFamily, resolveKeyedSoundFamily } from '../engines/audio/soundRegistry';
import { normalizeCapsuleSoundKey } from '../components/pip/types';

afterEach(() => vi.unstubAllGlobals());

const plan = {
  wakeMin: 285, bedtimeMin: 1290, dayStartMin: 285, sunriseMin: 360, maghribMin: 1080,
  qailulahStartMin: 780, qailulahDurationMin: 20, isFastingToday: false, suhoorStartMin: null,
  hydrationSlots: [{ cupIndex: 5, timeMinutes: 600 }], cupSizeMl: 250,
};
const shared = {
  lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true },
  dailyRhythmPlan: plan,
  prayers: [{ id: 'dhuhr', isObligatory: true, adhanMinutes: 720, alarmMinutes: 717, nameAr: 'الظهر', emojiPair: '🕌' }],
  quietMode: 'normal', includePrayerAnchors: true, lowEnergyActive: false, travelState: { active: false },
  waterRemindersEnabled: true, hydrationToday: { slots: [false], cupsLogged: 0 },
  medications: [{ id: 'm1', name: 'x', time24: '08:00' }],
  liveBlocks: [{ id: 'blk', categoryAr: 'درس', emojiPair: '📚', startMin: 660, durationMin: 30, source: 'offline' }],
  googleTasks: [], dayTasks: [{ id: 'd1', title: 't', startMin: 690, completed: false }],
  habits: [{ id: 'h1', title: '📖 قراءة', status: 'active', anchor: 'fixed', fixedTime24: '15:00', durationMin: 10, completedDates: [] }],
  resolvedHabits: [{ habit: { id: 'h1' }, slot: { startMin: 900 } }],
};

const alarms = () =>
  buildExactAlarms({
    ...shared, activeTimeZone: 'UTC', todayCairoIso: '2026-01-01', quietUntilTs: null, adhanOverrideSilent: false,
    sanctuaryOverrideUntilMs: 0, sunlightSettings: { enabled: false }, sunlightSessions: [], targetCups: 8,
  } as unknown as BuildExactAlarmsInput);

const webCalls = () => {
  const triggerTaskAlert = vi.fn(() => true);
  const p = {
    ...shared, activeTimeZone: 'UTC', activeSanctuary: { type: 'none' }, triggerTaskAlert,
    firedReminderKeysRef: { current: new Set<string>() }, acknowledgedBlockIdsRef: { current: new Set<string>() },
  } as unknown as UseRemindersEffectParams;
  const ctx: ReminderCheckCtx = { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true };
  [checkPrayerReminders, checkWaterReminders, checkMedicationReminders, checkLiveBlockReminders, checkTaskReminders,
    checkHabitReminders, checkWakeReminder, checkSleepReminder, checkNapReminder].forEach((check) => check(p, ctx));
  return triggerTaskAlert.mock.calls as unknown as [string, string, { occurrenceKey: string; blockId?: string }][];
};

describe('shared occurrenceKey', () => {
  it('phone alarms carry exactly the keys the web checkers use', () => {
    const phone = alarms().map((a) => a.occurrenceKey).sort();
    expect(phone).toEqual(webCalls().map((c) => c[2].occurrenceKey).sort());
    expect(phone).toHaveLength(9);
  });

  it('leaves the Android alarm ids unchanged', () => {
    expect(alarms().map((a) => a.id)).toEqual(expect.arrayContaining([
      'water_2026-01-01_5', 'med_2026-01-01_m1_08:00', 'prayer_2026-01-01_dhuhr', 'event_2026-01-01_blk_660',
      'daytask_2026-01-01_d1_690', 'wake_2026-01-01', 'sleep_2026-01-01',
    ]));
  });

  it('a block closes only its own card', () => {
    expect(isBlockAlert({ occurrenceKey: 'blk_2026-01-01_660', blockId: 'blk' }, 'blk', '2026-01-01')).toBe(true);
    expect(isBlockAlert({ occurrenceKey: 'water_5_2026-01-01_600' }, 'blk', '2026-01-01')).toBe(false);
    expect(isBlockAlert({ occurrenceKey: 'blk_x_2026-01-01_660', blockId: 'blk_x' }, 'blk', '2026-01-01')).toBe(false);
    expect(isBlockAlert({ blockId: 'blk' }, 'blk', '2026-01-01')).toBe(true);
    expect(isBlockAlert({}, 'blk', '2026-01-01')).toBe(false);
  });
});

describe('water cup dedupe', () => {
  it('dismissing cup 5 does not block cups 3–7', () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('window', {
      localStorage: { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) },
    });
    vi.useFakeTimers({ now: Date.UTC(2026, 0, 1, 10) });
    addDismissedKeys(['water_2026-01-01_5']);
    expect([3, 4, 5, 6, 7].map((cup) => isOccurrenceDismissed(`water_2026-01-01_${cup}`))).toEqual([false, false, true, false, false]);
    vi.useRealTimers();
  });
});

describe('sound routing', () => {
  it('dinner is not the Isha prayer', () => {
    expect(classifyTaskSound('عشاء خفيف مبكر', '🥗 🍏', false)).not.toBe('prayer');
    expect(classifyTaskSound('عشاء مع العائلة', '📅', false)).not.toBe('prayer');
    expect(classifyTaskSound('وجبة العشاء', '🍽️', false)).not.toBe('prayer');
    expect(classifyTaskSound('أذان -3 د · العشاء', '🕌 🌃', true)).toBe('prayer');
    expect(classifyTaskSound('العشاء', '', false)).toBe('prayer');
  });

  it('habits follow their emoji/title, sunlight follows its key', () => {
    expect(resolveHabitSoundFamily('📖')).toBe('focus');
    expect(resolveHabitSoundFamily('📌', 'مشي المساء')).toBe('movement');
    expect(resolveHabitSoundFamily('📌', 'ترتيب المكتب')).toBe('habit_done');
    expect(resolveKeyedSoundFamily('habit_h1_2026-01-01_900', '📖')).toBe('focus');
    expect(resolveKeyedSoundFamily('sunlight_lead_noon_2026-01-01_700', '☀️')).toBe('noon_sun');
    expect(resolveKeyedSoundFamily('sunlight_end_morning_2026-01-01_400', '🌅')).toBe('sunlight_end');
    expect(alarms().find((a) => a.id.startsWith('habit_'))?.soundFamily).toBe('focus');
  });

  it('a sun session rings once per minute, never as a prayer block', () => {
    const block = { id: 'sunlight_morning', categoryAr: 'شمس الصباح', emojiPair: '🌅', startMin: 375, durationMin: 20, isAnchor: true, source: 'offline' };
    const triggerTaskAlert = vi.fn(() => true);
    checkLiveBlockReminders(
      { ...shared, liveBlocks: [block], triggerTaskAlert, firedReminderKeysRef: { current: new Set() }, acknowledgedBlockIdsRef: { current: new Set() } } as unknown as UseRemindersEffectParams,
      { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true }
    );
    expect(triggerTaskAlert).not.toHaveBeenCalled();
    const phoneAt = (leadMinutes: number) =>
      buildExactAlarms({
        ...shared, activeTimeZone: 'UTC', todayCairoIso: '2026-01-01', quietUntilTs: null, sanctuaryOverrideUntilMs: 0,
        liveBlocks: [block], habits: [], sunlightSettings: { enabled: true }, targetCups: 8,
        sunlightSessions: [{ id: 'morning', enabled: true, startMinutes: 375, endMinutes: 395, alertMinutes: 375 - leadMinutes, leadMinutes, durationMinutes: 20 }],
      } as unknown as BuildExactAlarmsInput).filter((a) => a.id.includes('sunlight_morning') || a.id.startsWith('sunlight_start'));
    for (const lead of [0, 2, 5]) {
      expect(phoneAt(lead)).toMatchObject([{
        id: 'sunlight_start_2026-01-01_morning', occurrenceKey: 'sunlight_start_morning_2026-01-01_0',
        triggerAtMs: Date.UTC(2026, 0, 1, 6, 15), soundFamily: 'sunrise',
      }]);
    }
  });

  it('capsule sound is only automatic or silent', () => {
    expect(normalizeCapsuleSoundKey('prayer')).toBe('default');
    expect(normalizeCapsuleSoundKey('none')).toBe('none');
  });

  it('applies meeting and prayer silence, keeping the prayer call and overrides', () => {
    expect(isAlertSoundMuted({ category: 'general' }, { type: 'meeting' })).toBe(true);
    expect(isAlertSoundMuted({ category: 'general' }, { type: 'prayer' })).toBe(true);
    expect(isAlertSoundMuted({ category: 'general', blockId: 'wake_alarm' }, { type: 'prayer' })).toBe(true);
    expect(isAlertSoundMuted({ category: 'general', occurrenceKey: 'wake_2026-01-01_285' }, { type: 'meeting' })).toBe(false);
    expect(isAlertSoundMuted({ category: 'general', occurrenceKey: 'sleep_nap_wake_2026-01-01_800' }, { type: 'meeting' })).toBe(true);
    expect(isAlertSoundMuted({ category: 'pomodoro' }, { type: 'meeting' })).toBe(true);
    expect(isAlertSoundMuted({ category: 'pomodoro' }, { type: 'prayer' })).toBe(true);
    expect(isAlertSoundMuted({ category: 'pomodoro' }, { type: 'sleep' })).toBe(false);
    expect(isAlertSoundMuted({ category: 'prayer' }, { type: 'meeting' })).toBe(false);
    expect(isAlertSoundMuted({ category: 'prayer' }, { type: 'meeting', vibrateOnly: true })).toBe(true);
    expect(isAlertSoundMuted({ category: 'prayer' }, { type: 'prayer' })).toBe(false);
    expect(isAlertSoundMuted({ category: 'prayer', soundRule: 'ring' }, { type: 'meeting' })).toBe(false);
    expect(isAlertSoundMuted({ category: 'general', soundRule: 'vibrate' }, { type: 'none' })).toBe(true);
  });
});

describe('meeting full mute', () => {
  it('keeps every phone alarm scheduled and stamps the meeting end', () => {
    const base = {
      ...shared, activeTimeZone: 'UTC', todayCairoIso: '2026-01-01', adhanOverrideSilent: false,
      sanctuaryOverrideUntilMs: 0, sunlightSettings: { enabled: false }, sunlightSessions: [], targetCups: 8,
    };
    const build = (quietMode: string, quietUntilTs: number | null) =>
      buildExactAlarms({ ...base, quietMode, quietUntilTs } as unknown as BuildExactAlarmsInput);
    const forever = build('silent_all', null);
    expect(forever.map((a) => a.id)).toEqual(alarms().map((a) => a.id));
    expect(forever.every((a) => a.meetingUntilMs === 0)).toBe(true);
    const until = Date.UTC(2026, 0, 1, 9);
    const timed = build('mute_audio', until);
    expect(timed.every((a) => a.meetingUntilMs === (a.triggerAtMs <= until ? until : undefined))).toBe(true);
    expect(alarms().some((a) => 'meetingUntilMs' in a)).toBe(false);
  });

  it('lets suhoor ring through a meeting without a bypass flag, but not through prayer', () => {
    const routed = (type: 'meeting' | 'prayer') =>
      handleSanctuaryAlert({
        activeSanctuary: { type, labelAr: '', vibrateOnly: false }, lifeProfile: DEFAULT_LIFE_PROFILE, category: 'general',
        alertKey: 'suhoor_2026-01-01_240', visibleTitle: 'x', visibleDescription: '', visibleSource: '', isAndroidNative: true,
        activeTimeZone: 'UTC', setSilentNotifications: vi.fn(), showToast: vi.fn(),
      });
    expect(routed('meeting')).toBe(false);
    expect(routed('prayer')).toBe(true);
  });

  it('leaves the web checkers firing so the policy can route them', () => {
    const triggerTaskAlert = vi.fn(() => true);
    const p = {
      ...shared, quietMode: 'silent_all', activeSanctuary: { type: 'meeting' }, triggerTaskAlert,
      firedReminderKeysRef: { current: new Set<string>() },
    } as unknown as UseRemindersEffectParams;
    const ctx: ReminderCheckCtx = { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true };
    [checkPrayerReminders, checkWakeReminder, checkSleepReminder, checkNapReminder].forEach((check) => check(p, ctx));
    expect(triggerTaskAlert).toHaveBeenCalledTimes(4);
  });
});

describe('nap alert', () => {
  it('rings on the phone and the web at nap end', () => {
    const nap = alarms().find((a) => a.id === 'sleep_nap_wake_2026-01-01');
    expect(nap).toMatchObject({ kind: 'event', soundFamily: 'wake', occurrenceKey: 'sleep_nap_wake_2026-01-01_800' });
    expect(alarms().filter((a) => a.id.startsWith('sleep_'))).toHaveLength(2); // bedtime + nap only
    expect(webCalls().map((c) => c[2].blockId)).toContain('sleep_nap_wake_alarm');
  });
});

describe('auto-snooze', () => {
  const card = { id: 'a', category: 'general' as const, createdAtMs: 0, durationMs: 60_000 };
  it('triggers only for an unanswered in-app card', () => {
    expect(shouldAutoSnooze(card, 59_000, false)).toBe(false);
    expect(shouldAutoSnooze(card, 60_000, false)).toBe(true);
    expect(shouldAutoSnooze(card, 60_000, true)).toBe(false);
    expect(shouldAutoSnooze({ ...card, id: 'charge_1' }, 60_000, false)).toBe(false);
    expect(shouldAutoSnooze({ ...card, category: 'water' }, 60_000, false)).toBe(false);
    expect(shouldAutoSnooze({ ...card, isTest: true }, 60_000, false)).toBe(false);
  });
});

describe('ending silence early', () => {
  const NOW = 1_000_000;
  const prayer = { type: 'prayer' as const, labelAr: 'p', vibrateOnly: true };
  const sleep = { type: 'sleep' as const, labelAr: 's', vibrateOnly: false };

  it('falls back to a running meeting instead of normal', () => {
    expect(resolveActiveSanctuary(prayer, NOW + 1, 'vibrate_only', NOW)).toMatchObject({ type: 'meeting', vibrateOnly: true });
    expect(resolveActiveSanctuary(sleep, NOW + 1, 'silent_all', NOW)).toMatchObject({ type: 'meeting', vibrateOnly: false });
    expect(resolveActiveSanctuary(prayer, NOW + 1, 'normal', NOW).type).toBe('none');
  });

  it('keeps the silence when there is no live override', () => {
    expect(resolveActiveSanctuary(prayer, NOW - 1, 'silent_all', NOW)).toBe(prayer);
  });
});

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
    expect(lock(378, 372).startMinutes).toBe(378);
    const drifted = lock(390, 385);
    expect([drifted.startMinutes, drifted.endMinutes]).toEqual([378, 398]);
    expect(sunlightOccurrenceKey('end', drifted, '2026-01-01')).toBe('sunlight_end_morning_2026-01-01_0');
    const snoozed = lock(395, 385, 5);
    expect(snoozed.endMinutes).toBe(403);
    expect(sunlightOccurrenceKey('end', snoozed, '2026-01-01')).toBe('sunlight_end_morning_2026-01-01_5');
  });

  it('keeps the pre-start times when the app slept through the start', () => {
    const mem = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) });
    lock(375, 370);
    const woke = lock(385, 380);
    expect([woke.startMinutes, woke.endMinutes]).toEqual([375, 395]);
  });

  it('rings sunlight alerts and fused habits once', () => {
    const profile = { ...DEFAULT_LIFE_PROFILE, soundRepeats: { ...DEFAULT_LIFE_PROFILE.soundRepeats!, general: 3 as const, walk_health: 3 as const } };
    expect(resolveAlertRepeatCount(profile, 'general', { occurrenceKey: 'sunlight_end_noon_2026-01-01_0' })).toBe(1);
    expect(resolveAlertRepeatCount(profile, 'general', { fusion: {} })).toBe(1);
    expect(resolveAlertRepeatCount(profile, 'general', { soundFamily: 'sunrise' })).toBe(1);
    expect(resolveAlertRepeatCount(profile, 'walk_health', { occurrenceKey: 'habit_h_2026-01-01_1', soundFamily: 'noon_sun' })).toBe(3);
    expect(resolveAlertRepeatCount(profile, 'general', { occurrenceKey: 'daytask_d_2026-01-01_1' })).toBe(3);
  });

  it('drops standalone red-sun and sunset alerts while the Red Sun session is on', () => {
    const fired = (enabled: boolean) => {
      const triggerTaskAlert = vi.fn(() => true);
      checkSolarReminders(
        {
          includePrayerAnchors: true, lowEnergyActive: false, sunlightEnabled: true, fusionSunSessions: [{ id: 'evening', enabled }],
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
