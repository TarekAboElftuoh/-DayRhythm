/** Round 1: exact alarms across Cairo's DST changes, today's wake in conflicts, high-latitude days. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, PrayerTimeItem } from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';

const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock('../engines/trueClock', () => ({ trueNowMs: () => clock.now }));
vi.mock('../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));
vi.mock('../utils/appHelpers', () => ({ extractTaskTimeMinutesForToday: () => null }));

import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import { checkSmartScheduleConflict } from '../engines/rhythm/smartConflicts';
import { isPrayerDayUsableForLinks, resolvePrayerWindows } from '../engines/prayer/prayerWindows';
import { resolveMagnetEdge } from '../engines/rhythm/habitMagnet';

const CAIRO = 'Africa/Cairo';
const prayer = (id: string, adhanMinutes: number) =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes, isObligatory: id !== 'sunrise', nameAr: id, emojiPair: '🕌' }) as unknown as PrayerTimeItem;
const day = (fajr: number, sunrise: number, dhuhr: number, asr: number, maghrib: number, isha: number) =>
  [prayer('fajr', fajr), prayer('sunrise', sunrise), prayer('dhuhr', dhuhr), prayer('asr', asr), prayer('maghrib', maghrib), prayer('isha', isha)];
const prayers = day(270, 360, 720, 915, 1080, 1170);
const plan = (over: Partial<DailyRhythmPlan> = {}) =>
  ({
    wakeMin: 300, dayStartMin: 300, bedtimeMin: 1380, sunriseMin: 360, maghribMin: 1080,
    qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false, hydrationSlots: [], ...over,
  }) as unknown as DailyRhythmPlan;

describe('DST: alarms queued the evening before ring at the local clock time', () => {
  beforeEach(() => { clock.now = 0; });

  // Cairo 2027: clocks jump forward at 00:00 on Apr 30 (+2 → +3) and back at the end of Oct 28 (+3 → +2).
  it.each([
    ['2027-04-29', '2027-04-30', '2027-04-29T18:00:00Z', '2027-04-30T01:30:00.000Z', '2027-04-30T02:00:00.000Z'],
    ['2027-10-28', '2027-10-29', '2027-10-28T17:00:00Z', '2027-10-29T02:30:00.000Z', '2027-10-29T03:00:00.000Z'],
  ])('from %s: Fajr 04:30 and wake 05:00 on %s', (todayIso, tomorrowIso, now, fajrUtc, wakeUtc) => {
    clock.now = Date.parse(now);
    const alarms = buildExactAlarms({
      activeTimeZone: CAIRO, todayCairoIso: todayIso, lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true },
      dailyRhythmPlan: plan(), quietMode: 'normal', quietUntilTs: null, adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0,
      lowEnergyActive: false, includePrayerAnchors: true, prayers, sunlightSettings: { enabled: false },
      sunlightSessions: [], waterRemindersEnabled: false, hydrationToday: undefined, targetCups: 8,
      travelState: { active: false }, medications: [], liveBlocks: [], googleTasks: [], habits: [],
      tomorrow: { iso: tomorrowIso, prayers, plan: plan() },
    } as unknown as BuildExactAlarmsInput);
    const at = (id: string) => new Date(alarms.find((a) => a.id === id)!.triggerAtMs).toISOString();
    expect(at(`prayer_${tomorrowIso}_fajr`)).toBe(fajrUtc);
    expect(at(`wake_${tomorrowIso}`)).toBe(wakeUtc);
  });

  it('handles the skipped and the repeated hour', () => {
    const iso = (d: string, min: number) => new Date(zonedMinuteToEpochMs(d, min, CAIRO)).toISOString();
    expect(iso('2027-04-30', 30)).toBe('2027-04-29T22:30:00.000Z'); // 00:30 does not exist → 01:30
    expect(iso('2027-10-28', 23 * 60 + 30)).toBe('2027-10-28T20:30:00.000Z'); // first of the two 23:30
  });
});

describe('post-midnight Isha alarm', () => {
  const BERLIN = 'Europe/Berlin'; // +2 in June
  const june = (isha: number) => day(150, 283, 790, 1030, 1293, isha);
  const isha = (now: string, today: PrayerTimeItem[], tomorrow: PrayerTimeItem[]) => {
    clock.now = Date.parse(now);
    return buildExactAlarms({
      activeTimeZone: BERLIN, todayCairoIso: '2027-06-20', lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: false },
      dailyRhythmPlan: plan(), quietMode: 'normal', quietUntilTs: null, adhanOverrideSilent: false, sanctuaryOverrideUntilMs: 0,
      lowEnergyActive: false, includePrayerAnchors: true, prayers: today, sunlightSettings: { enabled: false },
      sunlightSessions: [], waterRemindersEnabled: false, hydrationToday: undefined, targetCups: 8,
      travelState: { active: false }, medications: [], liveBlocks: [], googleTasks: [], habits: [],
      tomorrow: { iso: '2027-06-21', prayers: tomorrow, plan: plan() },
    } as unknown as BuildExactAlarmsInput)
      .filter((a) => a.id.endsWith('_isha'))
      .map((a) => [a.id, a.occurrenceKey, new Date(a.triggerAtMs).toISOString()]);
  };
  const noon = '2027-06-20T10:00:00Z';
  const tonight = (minute: number, utc: string) => ['prayer_2027-06-21_isha', `prayer_isha_2027-06-21_${minute}`, utc];

  it("queues tonight's Isha on tomorrow's date, at tomorrow's own minute", () => {
    expect(isha(noon, june(20), june(19))).toEqual([tonight(19, '2027-06-20T22:19:00.000Z')]);
  });

  it('keeps the one still pending just after midnight beside it', () => {
    expect(isha('2027-06-19T22:05:00Z', june(20), june(19)).map(([id]) => id)).toEqual(['prayer_2027-06-20_isha', 'prayer_2027-06-21_isha']);
  });

  it("uses today's minute when tomorrow's Isha is back before midnight", () => {
    expect(isha(noon, june(1), june(1438))).toEqual([tonight(1, '2027-06-20T22:01:00.000Z')]);
  });

  it("adds nothing when tonight's Isha rings before midnight", () => {
    expect(isha(noon, june(1430), june(1))).toEqual([['prayer_2027-06-20_isha', 'prayer_isha_2027-06-20_1430', '2027-06-20T21:50:00.000Z']]);
    // The adhan is after midnight but its lead is not: today's build already has it.
    const led = june(3).map((p) => (p.id === 'isha' ? { ...p, alarmMinutes: 1438 } : p));
    // Tomorrow's own 23:58 rides along as a normal next-day prayer.
    expect(isha(noon, led, led)).toEqual([
      ['prayer_2027-06-20_isha', 'prayer_isha_2027-06-20_1438', '2027-06-20T21:58:00.000Z'],
      tonight(1438, '2027-06-21T21:58:00.000Z'),
    ]);
  });
});

describe("conflict check uses today's wake", () => {
  it("flags a time before today's wake even when tomorrow's is earlier", () => {
    const check = (time24: string, p: DailyRhythmPlan) =>
      checkSmartScheduleConflict({
        time24, durationMinutes: 10, prayers: [], plan: p, profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [],
      }).warnings.some((w) => w.includes('النوم'));
    // Today is a normal day (wake 05:00), tomorrow is a fast (wake 03:00).
    expect(check('04:00', plan({ dayStartMin: 300, wakeMin: 180 }))).toBe(true);
    // Today is the fast (wake 03:00), tomorrow is normal.
    expect(check('04:00', plan({ dayStartMin: 180, wakeMin: 300 }))).toBe(false);
  });
});

describe('high latitude', () => {
  // Berlin / London midsummer: Isha lands after midnight.
  const berlin = day(150, 283, 790, 1030, 1293, 20);

  it("treats a post-midnight Isha as tonight's window without moving the Adhan", () => {
    const windows = resolvePrayerWindows(berlin, undefined, 2);
    expect(windows.find((w) => w.prayer.id === 'isha')).toMatchObject({ startMin: 1460, endMin: 1480, durationMin: 20 });
    expect(windows.find((w) => w.prayer.id === 'maghrib')).toMatchObject({ startMin: 1293, endMin: 1313 });
    expect(berlin.find((p) => p.id === 'isha')!.adhanMinutes).toBe(20);
    expect(isPrayerDayUsableForLinks(berlin)).toBe(true);
  });

  it('marks an out-of-order Tromsø day as unusable for links', () => {
    const tromso = day(400, 690, 705, 685, 720, 900); // Asr before Dhuhr
    expect(isPrayerDayUsableForLinks(tromso)).toBe(false);
    const ctx = { todayIso: '2026-11-25', prayers: tromso, plan: plan() };
    expect(resolveMagnetEdge({ period: 'dhuhr', edge: 'after' }, ctx)).toBeNull();
    expect(resolveMagnetEdge({ period: 'sun-noon', edge: 'after' }, ctx)).toBeNull();
    expect(() => resolvePrayerWindows(tromso, undefined, 3)).not.toThrow();
  });
});
