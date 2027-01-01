/** Owner decisions: the adhan switch wins in full mute, and the assistant no longer offers the white days. */
import { describe, expect, it, vi } from 'vitest';

const clock = vi.hoisted(() => ({ now: Date.UTC(2026, 0, 1) }));
vi.mock('../../trueClock', () => ({ trueNowMs: () => clock.now }));

import { buildChatTools } from '../../../ai/registry';
import { isAlertSoundMuted } from '../../../app/alertAudioPolicy';
import { buildExactAlarms, type BuildExactAlarmsInput } from '../../../app/buildExactAlarms';
import { input as alarmInput, prayers } from '../../../app/exactAlarmTestFixtures';
import { checkPrayerReminders } from '../../../app/reminderCheckers/prayerSolarCheckers';
import type { UseRemindersEffectParams } from '../../../app/reminderCheckers/types';
import { sanitizeLifeProfile } from '../../../app/sanitizers';
import { DAYRHYTHM_SYSTEM_INSTRUCTION } from '../../../services/gemini/systemInstruction';
import { formatSettingsSchemaForGemini, validateAndNormalizeSettingsPatch } from '../../../utils/settingsPatchValidator';

const obligatory = prayers.map((p) => ({ ...p, isObligatory: p.id !== 'sunrise' }));
const alarms = (over: Partial<BuildExactAlarmsInput>) => buildExactAlarms(alarmInput({
  includePrayerAnchors: true, prayers: obligatory, sunlightSettings: { enabled: false } as BuildExactAlarmsInput['sunlightSettings'],
  sunlightSessions: [], liveBlocks: [], habits: [], ...over,
}));
const adhans = (over: Partial<BuildExactAlarmsInput>) => alarms(over).filter((a) => a.id.startsWith('prayer_'));

describe('adhan in full mute', () => {
  it.each(['silent_all', 'mute_audio'] as const)('the phone rings it only when the switch is on (%s)', (quietMode) => {
    expect(adhans({ quietMode, adhanOverrideSilent: true }).map((a) => a.muted)).toEqual([undefined, undefined, undefined, undefined, undefined]);
    expect(adhans({ quietMode, adhanOverrideSilent: false }).map((a) => a.muted)).toEqual([true, true, true, true, true]);
  });

  it('mutes nothing but the adhan, and only until the mute ends', () => {
    const until = Date.UTC(2026, 0, 1, 13);
    const timed = alarms({ quietMode: 'silent_all', quietUntilTs: until, adhanOverrideSilent: false });
    for (const a of timed.filter((x) => !x.id.startsWith('sleep_'))) {
      expect(Boolean(a.muted), a.id).toBe(a.id.startsWith('prayer_') && a.triggerAtMs <= until);
    }
    expect(adhans({ quietMode: 'normal', adhanOverrideSilent: false }).some((a) => a.muted)).toBe(false);
  });

  it('the PC follows the same switch', () => {
    const muted = (quietMode: string, adhanOverrideSilent: boolean) => {
      const triggerTaskAlert = vi.fn(() => true);
      checkPrayerReminders({
        includePrayerAnchors: true, prayers: obligatory.slice(0, 1), quietMode, adhanOverrideSilent, triggerTaskAlert,
        firedReminderKeysRef: { current: new Set<string>() },
      } as unknown as UseRemindersEffectParams, { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true });
      const { soundRule } = (triggerTaskAlert.mock.calls as unknown as Array<[string, string, { soundRule?: 'ring' | 'vibrate' }]>)[0][2];
      return isAlertSoundMuted({ category: 'prayer', soundRule }, { type: quietMode === 'normal' ? 'none' : 'meeting' });
    };
    expect([muted('silent_all', true), muted('mute_audio', true), muted('normal', false)]).toEqual([false, false, false]);
    expect([muted('silent_all', false), muted('mute_audio', false)]).toEqual([true, true]);
  });
});

describe('white days', () => {
  const WHITE = /بيض|white ?days/i;
  it('the assistant neither offers them nor lists them as a setting', () => {
    expect(JSON.stringify(buildChatTools(true))).not.toMatch(WHITE);
    expect(DAYRHYTHM_SYSTEM_INSTRUCTION).not.toMatch(WHITE);
    expect(formatSettingsSchemaForGemini(sanitizeLifeProfile({}))).not.toMatch(WHITE);
  });

  it('an old request still gets a clear no', () => {
    const { errors, profilePatch } = validateAndNormalizeSettingsPatch(sanitizeLifeProfile({}), { fastingWhiteDays: true });
    expect([errors.length, profilePatch]).toEqual([1, {}]);
  });
});
