/** The phone silences from time windows, the web from the minute: both must agree on every minute of the day. */
import { describe, expect, it, vi } from 'vitest';
import type { LifeProfile } from '../../../types/dayrhythm';

const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock('../../trueClock', () => ({ trueNowMs: () => clock.now }));

import { buildPrayerSilenceWindows, buildSleepSilenceWindows } from '../../../app/exactAlarms/prayerSilenceWindows';
import { normalizeSanctuaryOverrideUntilMs } from '../../../app/sanctuaryOverrideStore';
import { policySilences, silenceStateOf } from '../../../app/silencePolicy';
import { evaluateAudioSanctuary } from '../../audio/sanctuary';
import { weekdayOfIso } from '../../prayer/prayerWindows';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { addDaysToIso, buildDayContext } from '../../rhythm/dayContext';
import { sleepNightOf } from '../../rhythm/sleepHabitWindow';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { CAIRO, LONDON } from './fixtures.test-helpers';

const NIGHT_SHIFT: Partial<LifeProfile> = { workEnabled: true, workStart24: '22:00', workEnd24: '06:00', workDays: [0, 1, 2, 3, 4, 5, 6] };
const setup = (iso: string, patch: Partial<LifeProfile>, loc = CAIRO) => {
  const profile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [], ...patch };
  const day = (d: string) => buildDayContext({ iso: d, location: loc, timeZone: loc.timeZone!, profile });
  const { plan, prayers } = day(iso);
  const at = (min: number) => zonedMinuteToEpochMs(iso, min, loc.timeZone!);
  clock.now = at(0);
  const input = { activeTimeZone: loc.timeZone!, todayCairoIso: iso, lifeProfile: profile, prayers, dailyRhythmPlan: plan, sanctuaryOverrideUntilMs: 0 };
  const web = (nowMin: number, meeting = false) => evaluateAudioSanctuary({
    nowMin, prayers, bedtimeMin: plan.bedtimeMin, wakeMin: plan.wakeMin, todaySuhoorStartMin: plan.todaySuhoorStartMin,
    prayerProfile: profile, meetingActive: meeting, meetingMuteFully: true, weekday: weekdayOfIso(iso), night: sleepNightOf(plan),
  });
  return { plan, day, at, input, web };
};
const covers = (windows: Array<{ startMs: number; endMs: number }>, ms: number) => windows.some((w) => ms >= w.startMs && ms < w.endMs);

describe('phone and web silence agree', () => {
  it.each([
    ['four normal weeks', '2027-05-01', {}], ['fast eves', '2027-05-01', { fastingDays: [1, 4] }], ['night shifts', '2027-05-01', NIGHT_SHIFT],
    ['Ramadan from its eve', '2027-02-05', {}], ['clocks forward', '2027-04-16', {}], ['clocks back', '2027-10-15', NIGHT_SHIFT],
  ] as Array<[string, string, Partial<LifeProfile>]>)('%s', (_name, from, patch) => {
    const bad: string[] = [];
    for (let i = 0; i < 28; i += 1) {
      const iso = addDaysToIso(from, i);
      const s = setup(iso, patch);
      const prayer = buildPrayerSilenceWindows(s.input);
      const sleep = buildSleepSilenceWindows(s.input);
      for (let min = 0; min < 1440; min += 1) {
        const type = s.web(min).type;
        const phone = covers(prayer, s.at(min)) ? 'prayer' : covers(sleep, s.at(min)) ? 'sleep' : 'none';
        if (type !== phone) bad.push(`${iso} ${min} web ${type} phone ${phone}`);
      }
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 30_000);

  it("keeps the queued days' prayers silent when the app stays closed", () => {
    const s = setup('2027-05-01', {});
    const later = [1, 2].map((n) => s.day(addDaysToIso('2027-05-01', n)));
    const windows = buildPrayerSilenceWindows({ ...s.input, tomorrow: later[0], laterAlarmDays: [later[1]] });
    expect(windows).toHaveLength(15);
    for (const d of later) {
      const dhuhr = d.prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
      expect(covers(windows, zonedMinuteToEpochMs(d.iso, dhuhr + 1, 'Africa/Cairo'))).toBe(true);
    }
  });

  it('keeps an Isha that runs past midnight silent on both sides of it', () => {
    const s = setup('2027-05-19', {}, LONDON);
    const input = { ...s.input, prayers: s.input.prayers.map((p) => (p.id === 'isha' ? { ...p, adhanMinutes: 1430 } : p)) };
    const windows = buildPrayerSilenceWindows(input);
    expect([1435, 1445, 5].map((min) => covers(windows, s.at(min)))).toEqual([true, true, true]);
  });
});

describe('sleep silence', () => {
  it('covers daytime core sleep after a night shift', () => {
    const { plan, web } = setup('2027-01-10', NIGHT_SHIFT);
    expect(plan.postFajrIsCore).toBe(true);
    expect(web(plan.postFajrStartMin!)).toMatchObject({ type: 'sleep', endsAtMin: plan.postFajrStartMin! + plan.postFajrDurationMin! });
    expect(web(plan.postFajrStartMin! + plan.postFajrDurationMin!).type).toBe('none');
  });

  it('a long Suhoor lead in a London summer never silences the daytime', () => {
    const { plan, web } = setup('2027-05-21', { fastingDays: [0, 1, 2, 3, 4, 5, 6], suhoorLeadMinutes: 120 }, LONDON);
    expect(plan.dayStartMin).toBeLessThan(200);
    expect(web(15 * 60).type).not.toBe('sleep');
  });

  it('a full-mute meeting that runs into sleep still lets a dose vibrate', () => {
    const { plan, web } = setup('2027-01-10', {});
    const late = web(plan.bedtimeAbsMin! + 5, true);
    expect(late).toMatchObject({ type: 'meeting', inSleep: true });
    expect(policySilences('other', silenceStateOf(late))).toBe(false);
    expect(policySilences('other', silenceStateOf(web(600, true)))).toBe(true);
  });

  it('ignores an override further away than a day', () => {
    expect(normalizeSanctuaryOverrideUntilMs(9e15, 1_000)).toBe(0);
    expect(normalizeSanctuaryOverrideUntilMs(61_000, 1_000)).toBe(61_000);
  });
});
