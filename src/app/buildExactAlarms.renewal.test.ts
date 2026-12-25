import { describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, MedicationItem, PrayerTimeItem } from '../types/dayrhythm';

const clock = vi.hoisted(() => ({ now: Date.UTC(2026, 0, 1) }));
vi.mock('../engines/trueClock', () => ({ trueNowMs: () => clock.now }));
vi.mock('../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));

import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { input, plan, prayers } from './exactAlarmTestFixtures';

const doseTimes = ['07:00', '09:30', '12:30', '15:00', '17:00', '20:00'];
const med = {
  id: 'm', name: 'دواء', time24: doseTimes[0], times24: doseTimes, doseNote: '', takenDateKey: '', calendarEventId: '',
} as MedicationItem;
const waterPlan = {
  ...plan,
  hydrationSlots: Array.from({ length: 8 }, (_, i) => ({ cupIndex: i + 1, timeMinutes: 480 + i * 90 })),
} as unknown as DailyRhythmPlan;
const obligatory = prayers.map((p) => ({ ...p, isObligatory: p.id !== 'sunrise' }) as PrayerTimeItem);
const days = Array.from({ length: 7 }, (_, i) => ({ iso: `2026-01-0${i + 2}`, prayers: obligatory, plan: waterPlan }));
const tasks = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, title: `مهمة ${i}`, emoji: '☑️', startMin: 600 + i, completed: false }));
const habits = Array.from({ length: 6 }, (_, i) => ({
  id: `h${i}`, title: `عادة ${i}`, status: 'active', anchor: 'duha', fixedTime24: `1${i}:15`, completedDates: [], durationMin: 15,
})) as unknown as DynamicHabit[];

const week = (over: Partial<BuildExactAlarmsInput> = {}) => input({
  includePrayerAnchors: true,
  prayers: obligatory,
  medications: [med],
  dailyRhythmPlan: waterPlan,
  waterRemindersEnabled: true,
  hydrationToday: { slots: [], cupsLogged: 0 } as unknown as BuildExactAlarmsInput['hydrationToday'],
  habits,
  dayTasks: tasks(70),
  tomorrow: days[0],
  laterAlarmDays: days.slice(1),
  ...over,
});
const renewalOf = (over: Partial<BuildExactAlarmsInput> = {}) =>
  buildExactAlarms(week(over)).filter((a) => a.id.startsWith('renewal_'));

describe('buildExactAlarms — medication reserve and renewal reminder', () => {
  it('keeps every dose of today and seven future days in a full batch', () => {
    const alarms = buildExactAlarms(week());
    expect(alarms).toHaveLength(120);
    expect(alarms.find((a) => a.id.startsWith('renewal_'))).toMatchObject({
      renewalMarker: true, batchTruncated: true,
    });
    expect(alarms.find((a) => a.kind === 'medication')).not.toHaveProperty('renewalMarker');
    const doses = alarms.filter((a) => a.kind === 'medication');
    expect(doses).toHaveLength(48);
    for (let day = 1; day <= 8; day++) {
      expect(doses.filter((a) => a.id.includes(`2026-01-0${day}`))).toHaveLength(6);
    }
    // Future prayers compete for the remaining slots and lose first.
    expect(alarms.filter((a) => a.id.startsWith('prayer_2026-01-08'))).toEqual([]);
  });

  it('moves a warning that would ring during sleep to the previous evening', () => {
    // Today's tasks fill the batch, so tomorrow's 04:30 Fajr is the first thing dropped.
    const [renewal] = renewalOf({ medications: [], waterRemindersEnabled: false, habits: [], dayTasks: tasks(130) });
    expect(renewal.triggerAtMs).toBe(Date.UTC(2026, 0, 1, 22, 30));
  });

  it('schedules one renewal reminder on the last covered day', () => {
    const [renewal, ...rest] = renewalOf({ includePrayerAnchors: false, prayers: [], dayTasks: tasks(3) });
    expect(rest).toEqual([]);
    expect(renewal).toMatchObject({
      id: 'renewal_2026-01-08',
      renewalMarker: true,
      title: 'افتح DayRhythm لتجديد التنبيهات',
      triggerAtMs: Date.UTC(2026, 0, 8, 6, 0),
    });
  });

  it('does not nag a today-heavy batch before the last day, and keeps the same time on rebuild', () => {
    const light = { medications: [], waterRemindersEnabled: false, habits: [], dayTasks: tasks(3) };
    const first = renewalOf(light)[0].triggerAtMs;
    clock.now += 3_600_000;
    try {
      expect(renewalOf(light)[0].triggerAtMs).toBe(first);
    } finally {
      clock.now -= 3_600_000;
    }
    expect(first).toBe(Date.UTC(2026, 0, 8, 6, 0));
  });

  it('warns before the first dose the cap had to drop', () => {
    const many = Array.from({ length: 3 }, (_, i) => ({ ...med, id: `m${i}` }));
    const alarms = buildExactAlarms(week({ medications: many }));
    expect(alarms.filter((a) => a.id.startsWith('renewal_'))).toMatchObject([
      { renewalMarker: true, batchTruncated: true },
    ]);
    // 144 doses into 119 slots: the earliest time with fewer than three alarms is the first one dropped.
    const times = days.flatMap((d) => doseTimes.map((t) => Date.parse(`${d.iso}T${t}:00Z`)));
    const kept = alarms.filter((a) => a.kind === 'medication');
    expect(kept).toHaveLength(119);
    const firstDropped = times.find((at) => kept.filter((a) => a.triggerAtMs === at).length < many.length)!;
    expect(firstDropped).toBeGreaterThan(clock.now);
    const renewal = alarms.find((a) => a.id.startsWith('renewal_'))!;
    expect(renewal.triggerAtMs).toBeLessThan(firstDropped);
  });

  it('adds no renewal when nothing beyond today is scheduled', () => {
    expect(renewalOf({ tomorrow: undefined, laterAlarmDays: undefined })).toEqual([]);
  });
});
