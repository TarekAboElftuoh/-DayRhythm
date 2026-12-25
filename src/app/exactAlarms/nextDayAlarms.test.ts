import { describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, MedicationItem, PrayerTimeItem } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../engines/rhythm/constants';

const clock = vi.hoisted(() => ({ now: Date.UTC(2026, 0, 1) }));
vi.mock('../../engines/trueClock', () => ({ trueNowMs: () => clock.now }));
vi.mock('../../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));

import { buildExactAlarms, type BuildExactAlarmsInput } from '../buildExactAlarms';
import { buildAlarmHorizon } from './nextDayAlarms';

const at = (day: number, min: number) => Date.UTC(2026, 0, day, 0, min);
const prayer = (id: string, adhanMinutes: number, isObligatory = true) =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes, isObligatory, nameAr: id, emojiPair: '🕌' }) as unknown as PrayerTimeItem;
const day = (isha = 1170) => [
  prayer('fajr', 270), prayer('sunrise', 360, false), prayer('dhuhr', 720),
  prayer('asr', 915), prayer('maghrib', 1080), prayer('isha', isha),
];
const plan = {
  wakeMin: 300, bedtimeMin: 1380, dayStartMin: 300, sunriseMin: 360, maghribMin: 1080, suhoorStartMin: null,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false, hydrationSlots: [], cupSizeMl: 250,
} as unknown as DailyRhythmPlan;

const input = (over: Partial<BuildExactAlarmsInput> = {}): BuildExactAlarmsInput => ({
  activeTimeZone: 'UTC',
  todayCairoIso: '2026-01-01',
  lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: false },
  dailyRhythmPlan: plan,
  quietMode: 'normal',
  quietUntilTs: null,
  adhanOverrideSilent: false,
  sanctuaryOverrideUntilMs: 0,
  lowEnergyActive: false,
  includePrayerAnchors: true,
  prayers: day(),
  sunlightSettings: { enabled: false } as BuildExactAlarmsInput['sunlightSettings'],
  sunlightSessions: [],
  waterRemindersEnabled: false,
  hydrationToday: undefined,
  targetCups: 8,
  travelState: { active: false } as BuildExactAlarmsInput['travelState'],
  medications: [],
  liveBlocks: [],
  habits: [],
  resolvedHabits: [],
  tomorrow: { iso: '2026-01-02', prayers: day(), plan },
  ...over,
});

const tasks = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, title: 'مهمة', emoji: '☑️', startMin: 600 + i, completed: false }));
const habit = { id: 'h1', title: '🧘 تأمل', status: 'active', anchor: 'duha', fixedTime24: '09:00', completedDates: [], durationMin: 15 } as unknown as DynamicHabit;
const med = { id: 'm', name: 'دواء', time24: '09:00', times24: ['09:00'], doseNote: '', takenDateKey: '', calendarEventId: '' } as MedicationItem;
const idsOf = (over: Partial<BuildExactAlarmsInput> = {}) => buildExactAlarms(input(over)).map((a) => a.id);
const on = (ids: string[], iso: string) => ids.filter((id) => id.includes(iso));
const obligatory = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];

describe('next-day batch', () => {
  it('keeps Maghrib and Isha ahead of Sleep in the 17:30 EET refresh', () => {
    const originalNow = clock.now;
    clock.now = Date.parse('2026-01-01T17:30:00+02:00');
    try {
      const ids = ['prayer_2026-01-01_maghrib', 'prayer_2026-01-01_isha', 'sleep_2026-01-01'];
      const upcoming = buildExactAlarms(input({
        activeTimeZone: 'Africa/Cairo',
        prayers: day(18 * 60 + 14).map((p) => p.id === 'maghrib' ? prayer('maghrib', 17 * 60 + 31) : p),
      })).filter(({ id }) => ids.includes(id));
      expect(upcoming.map(({ id, kind, triggerAtMs }) => [id, kind, triggerAtMs])).toEqual([
        [ids[0], 'prayer', Date.parse('2026-01-01T17:31:00+02:00')],
        [ids[1], 'prayer', Date.parse('2026-01-01T18:14:00+02:00')],
        [ids[2], 'event', Date.parse('2026-01-01T23:00:00+02:00')],
      ]);
    } finally {
      clock.now = originalNow;
    }
  });

  it("queues every obligatory prayer of tomorrow at tomorrow's own time, and no solar alert", () => {
    const next = buildExactAlarms(input()).filter((a) => a.id.includes('2026-01-02') && !a.id.startsWith('renewal_'));
    expect(next.map((a) => a.id)).toEqual(obligatory.map((p) => `prayer_2026-01-02_${p}`));
    expect(next.map((a) => a.triggerAtMs)).toEqual([270, 720, 915, 1080, 1170].map((m) => at(2, m)));
  });

  it("queues tonight's post-midnight Isha once, in place of tomorrow's id", () => {
    const alarms = buildExactAlarms(input({ prayers: day(30), tomorrow: { iso: '2026-01-02', prayers: day(31), plan } }));
    expect(alarms.filter((a) => a.id === 'prayer_2026-01-02_isha').map((a) => a.triggerAtMs)).toEqual([at(2, 31)]);
  });

  it("does not ring tomorrow's post-midnight Isha a day early", () => {
    const ids = idsOf({ prayers: day(1430), tomorrow: { iso: '2026-01-02', prayers: day(5), plan } });
    expect(ids).not.toContain('prayer_2026-01-02_isha');
    expect(ids).toContain('prayer_2026-01-02_maghrib');
  });
});

describe('seven-day alarm horizon', () => {
  it('queues dated prayers, doses and wake-ups with unique IDs and occurrence keys', () => {
    const p = input({
      activeTimeZone: 'Africa/Cairo',
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true, fastingDays: [] },
      medications: [med],
    });
    const horizon = buildAlarmHorizon({
      ...p,
      location: { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.04, lng: 31.24, tzOffsetHours: 2, timeZone: 'Africa/Cairo' },
    });
    const alarms = buildExactAlarms({ ...p, ...horizon });
    expect(alarms.length).toBeLessThanOrEqual(120);
    for (let date = 2; date <= 8; date++) {
      const iso = `2026-01-0${date}`;
      const ids = on(alarms.map((alarm) => alarm.id), iso);
      expect(ids).toEqual(expect.arrayContaining(obligatory.map((prayerId) => `prayer_${iso}_${prayerId}`)));
      expect(ids).toContain(`wake_${iso}`);
      expect(ids.some((id) => id.startsWith(`med_${iso}_m_`))).toBe(true);
    }
    expect(new Set(alarms.map((alarm) => alarm.id)).size).toBe(alarms.length);
    const keys = alarms.flatMap((alarm) => alarm.occurrenceKey ? [alarm.occurrenceKey] : []);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('carries late Isha across the next midnight once', () => {
    const alarms = buildExactAlarms(input({
      tomorrow: { iso: '2026-01-02', prayers: day(5), plan },
      laterAlarmDays: [{ iso: '2026-01-03', prayers: day(6), plan }],
    })).filter((alarm) => alarm.id.endsWith('_isha'));
    expect(alarms.map(({ id, triggerAtMs }) => [id, triggerAtMs])).toEqual([
      ['prayer_2026-01-01_isha', at(1, 1170)],
      ['prayer_2026-01-03_isha', at(3, 6)],
    ]);
  });

  it('keeps both Ishas when the late one and the next evening one share a date', () => {
    const alarms = buildExactAlarms(input({
      tomorrow: { iso: '2026-01-02', prayers: day(5), plan },
      laterAlarmDays: [{ iso: '2026-01-03', prayers: day(), plan }],
    })).filter((alarm) => alarm.id.startsWith('prayer_2026-01-03_') && alarm.id.endsWith('_isha'));
    expect(alarms.map(({ id, triggerAtMs }) => [id, triggerAtMs])).toEqual([
      ['prayer_2026-01-03_late_isha', at(3, 5)],
      ['prayer_2026-01-03_isha', at(3, 1170)],
    ]);
  });
});

describe('the 120-alarm cap with a next-day batch', () => {
  it("keeps every one of today's prayers, habits and tasks and trims only tomorrow's", () => {
    const over = { dayTasks: tasks(105), habits: [habit], medications: [med] };
    const today = idsOf({ ...over, tomorrow: undefined });
    const full = idsOf(over);
    expect(today.length).toBeLessThan(120);
    expect(full).toHaveLength(120);
    expect(full).toEqual(expect.arrayContaining(today));
    expect(today.some((id) => id.startsWith('habit_'))).toBe(true);
    expect(on(full, '2026-01-02').length).toBeLessThan(on(idsOf({ ...over, dayTasks: [] }), '2026-01-02').length);
  });

  it("keeps tomorrow's dose and drops the rest of the next day when today fills the cap", () => {
    const ids = idsOf({ dayTasks: tasks(130), habits: [habit], medications: [med] });
    expect(ids).toHaveLength(120);
    expect(on(ids, '2026-01-02').filter((id) => !id.startsWith('renewal_')))
      .toEqual([expect.stringMatching(/^med_2026-01-02_m_/)]);
    expect(ids.filter((id) => id.startsWith('prayer_2026-01-01_'))).toHaveLength(5);
    expect(ids.some((id) => id.startsWith('habit_'))).toBe(true);
  });

  it("keeps tonight's post-midnight Isha at prayer rank", () => {
    const ids = idsOf({ prayers: day(30), tomorrow: { iso: '2026-01-02', prayers: day(31), plan }, dayTasks: tasks(130) });
    expect(on(ids, '2026-01-02').filter((id) => !id.startsWith('renewal_'))).toEqual(['prayer_2026-01-02_isha']);
  });
});
