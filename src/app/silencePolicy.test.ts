import { describe, expect, it } from 'vitest';
import { classifyAlertRole, policySilences, silenceStateOf, type AlertRole, type SilenceState } from './silencePolicy';

const state = (over: Partial<SilenceState> = {}): SilenceState => ({ inPrayerSilence: false, meeting: 'off', inSleep: false, ...over });
const roles: AlertRole[] = ['prayer', 'wake', 'charge', 'other'];

describe('policySilences', () => {
  it.each<[string, SilenceState, AlertRole[]]>([
    ['nothing active', state(), []],
    ['prayer silence', state({ inPrayerSilence: true }), ['wake', 'charge', 'other']],
    ['prayer silence during a meeting', state({ inPrayerSilence: true, meeting: 'full' }), ['wake', 'charge', 'other']],
    ['meeting full mute', state({ meeting: 'full' }), ['charge', 'other']],
    ['vibrate-only meeting', state({ meeting: 'vibrate' }), ['charge']],
    ['sleep silence', state({ inSleep: true }), ['charge']],
  ])('%s', (_name, s, silenced) => {
    expect(roles.filter((r) => policySilences(r, s))).toEqual(silenced);
  });
});

describe('classifyAlertRole', () => {
  it.each<[string | undefined, string, AlertRole]>([
    ['prayer_2026-01-01_dhuhr', 'prayer', 'prayer'],
    [undefined, 'prayer', 'prayer'],
    ['solar_redsun_2026-01-01', 'prayer', 'other'],
    ['solar_maghrib_2026-01-01', 'prayer', 'other'],
    ['redSun_2026-01-01_1050', 'general', 'other'],
    ['wake_2026-01-01_285', 'general', 'wake'],
    ['wake_alarm', 'general', 'wake'],
    ['suhoor_2026-01-01', 'event', 'wake'],
    ['sleep_2026-01-01', 'event', 'other'],
    ['sleep_nap_wake_2026-01-01_800', 'general', 'other'],
    ['focus_pomodoro', 'pomodoro', 'other'],
    ['med_m1_2026-01-01_480', 'medication', 'other'],
    ['live_7100', 'charge', 'charge'],
    ['charge_abc', 'general', 'charge'],
  ])('%s (%s) is %s', (key, kind, role) => {
    expect(classifyAlertRole(key, kind)).toBe(role);
  });
});

describe('silenceStateOf', () => {
  it('maps the active sanctuary', () => {
    expect(silenceStateOf({ type: 'none' })).toEqual(state());
    expect(silenceStateOf({ type: 'prayer', vibrateOnly: true })).toEqual(state({ inPrayerSilence: true }));
    expect(silenceStateOf({ type: 'meeting', vibrateOnly: false })).toEqual(state({ meeting: 'full' }));
    expect(silenceStateOf({ type: 'meeting', vibrateOnly: true })).toEqual(state({ meeting: 'vibrate' }));
    expect(silenceStateOf({ type: 'sleep', vibrateOnly: false })).toEqual(state({ inSleep: true }));
  });
});
