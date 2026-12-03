import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, GeoLocation, MedicationItem, PrayerTimeItem } from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';

const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock('../engines/trueClock', () => ({ trueNowMs: () => clock.now }));
vi.mock('../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));
vi.mock('../utils/appHelpers', () => ({ extractTaskTimeMinutesForToday: () => null }));

import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { buildTomorrowAlarmDay } from './exactAlarms/nextDayAlarms';
import { resolveHabitsForDay } from '../engines/rhythm/resolveHabits';
import { checkSuhoorReminder } from './reminderCheckers/sleepSuhoorCheckers';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './reminderCheckers/types';

const at = (day: number, min: number) => Date.UTC(2026, 0, day, 0, min);
const cairo = { lat: 30.0444, lng: 31.2357, timeZone: 'Africa/Cairo' } as GeoLocation;
const noTravel = { active: false } as BuildExactAlarmsInput['travelState'];

const prayer = (id: string, adhanMinutes: number, isObligatory = true) =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes, isObligatory, nameAr: id, emojiPair: '🕌' }) as unknown as PrayerTimeItem;
const prayers = [
  prayer('fajr', 270), prayer('sunrise', 360, false), prayer('dhuhr', 720),
  prayer('asr', 915), prayer('maghrib', 1080), prayer('isha', 1170),
];
const plan = {
  wakeMin: 300, bedtimeMin: 1380, dayStartMin: 300, sunriseMin: 360, maghribMin: 1080, suhoorStartMin: null,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false, hydrationSlots: [], cupSizeMl: 250,
} as unknown as DailyRhythmPlan;

const input = (over: Partial<BuildExactAlarmsInput> = {}): BuildExactAlarmsInput => ({
  activeTimeZone: 'UTC',
  todayCairoIso: '2026-01-01',
  lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: false, suhoorLeadMinutes: 45 },
  dailyRhythmPlan: plan,
  quietMode: 'normal',
  quietUntilTs: null,
  adhanOverrideSilent: false,
  sanctuaryOverrideUntilMs: 0,
  lowEnergyActive: false,
  includePrayerAnchors: false,
  prayers,
  sunlightSettings: { enabled: false } as BuildExactAlarmsInput['sunlightSettings'],
  sunlightSessions: [],
  waterRemindersEnabled: false,
  hydrationToday: undefined,
  targetCups: 8,
  travelState: noTravel,
  medications: [],
  liveBlocks: [],
  googleTasks: [],
  habits: [],
  resolvedHabits: [],
  ...over,
});

const med: MedicationItem = {
  id: 'm', name: 'دواء', time24: '09:00', times24: ['09:00'], doseNote: '', takenDateKey: '', calendarEventId: '',
};
const fastingTomorrow = {
  iso: '2026-01-02',
  prayers,
  plan: {
    ...plan, isFastingToday: true, dayStartMin: 225, todaySuhoorStartMin: 225,
    hydrationSlots: [{ cupIndex: 1, timeMinutes: 1100, silent: false }],
  } as unknown as DailyRhythmPlan,
};
const ids = (over: Partial<BuildExactAlarmsInput>) => buildExactAlarms(input(over)).map((a) => a.id);

beforeEach(() => {
  clock.now = at(1, 0);
});

describe('two habits in one period', () => {
  const habit = (id: string) =>
    ({ id, title: `🧘 ${id}`, status: 'active', anchor: 'after-dhuhr', durationMin: 30, completedDates: [] }) as unknown as DynamicHabit;

  it('rings each at its own list time', () => {
    const habits = [habit('a'), habit('b')];
    const resolved = resolveHabitsForDay({
      habits, prayers, plan, profile: DEFAULT_LIFE_PROFILE, occupiedBlocks: [], calendarEvents: [],
      todayIso: '2026-01-01', timeZone: 'UTC',
      freeWindows: [{ startMin: 756, endMin: 900, durationMin: 144, label: 'بعد الظهر' }],
    });
    const listTimes = resolved.map((r) => r.slot!.startMin);
    expect(new Set(listTimes).size).toBe(2);
    const alarms = buildExactAlarms(input({ habits, resolvedHabits: resolved })).filter((a) => a.id.startsWith('habit_'));
    expect(alarms.map((a) => a.triggerAtMs)).toEqual(listTimes.map((m) => at(1, m)));
  });
});

describe('the 60-alarm batch limit', () => {
  it("keeps tomorrow's wake-up when earlier alarms fill the batch", () => {
    clock.now = at(1, 30);
    const dayTasks = Array.from({ length: 70 }, (_, i) => ({
      id: `t${i}`, title: 'مهمة', emoji: '☑️', startMin: 600 + i, completed: false,
    }));
    const alarms = buildExactAlarms(input({
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true },
      dailyRhythmPlan: { ...plan, dayStartMin: 0 },
      dayTasks,
    }));
    expect(alarms).toHaveLength(60);
    expect(alarms.at(-1)?.id).toBe('wake_2026-01-02');
    expect(alarms.map((a) => a.triggerAtMs)).toEqual(alarms.map((a) => a.triggerAtMs).sort((x, y) => x - y));
  });
});

describe('alarms across midnight', () => {
  beforeEach(() => {
    clock.now = at(1, 22 * 60);
  });

  it("queues tomorrow's Fajr, dose, water and Suhoor with the wake alarm off", () => {
    const alarms = buildExactAlarms(input({
      includePrayerAnchors: true, medications: [med], waterRemindersEnabled: true, tomorrow: fastingTomorrow,
    }));
    const byId = new Map(alarms.map((a) => [a.id, a]));
    expect(byId.get('prayer_2026-01-02_fajr')?.triggerAtMs).toBe(at(2, 270));
    // The fast shifts the 09:00 dose, so only its day and medication are fixed.
    expect(alarms.find((a) => a.id.startsWith('med_2026-01-02_m_'))?.triggerAtMs).toBeGreaterThanOrEqual(at(2, 0));
    expect(byId.get('water_2026-01-02_1')?.triggerAtMs).toBe(at(2, 1100));
    expect(byId.get('suhoor_2026-01-02')).toMatchObject({ triggerAtMs: at(2, 225), soundFamily: 'wake' });
    expect(alarms.some((a) => a.id.startsWith('prayer_2026-01-02') && !a.id.endsWith('fajr'))).toBe(false);
  });

  it('does not add a second Suhoor beside the combined wake alarm', () => {
    const all = ids({
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true, suhoorLeadMinutes: 45 },
      dailyRhythmPlan: { ...plan, wakeMin: 225, suhoorStartMin: 225 },
      tomorrow: fastingTomorrow,
    });
    expect(all).toContain('wake_2026-01-02');
    expect(all).not.toContain('suhoor_2026-01-02');
  });

  it('queues no Suhoor when tomorrow is not a fast', () => {
    expect(ids({ tomorrow: { iso: '2026-01-02', prayers, plan } })).not.toContain('suhoor_2026-01-02');
  });

  it("computes tomorrow's own date and prayers", () => {
    const day = buildTomorrowAlarmDay({
      todayCairoIso: '2026-01-31', location: cairo, activeTimeZone: 'Africa/Cairo',
      lifeProfile: DEFAULT_LIFE_PROFILE, travelState: noTravel,
    });
    expect(day.iso).toBe('2026-02-01');
    expect(day.prayers.some((p) => p.id === 'fajr')).toBe(true);
  });
});

describe('Suhoor parity and category labels', () => {
  const fasting = { ...plan, isFastingToday: true, dayStartMin: 225, todaySuhoorStartMin: 225 };

  it('uses one Suhoor emoji, title and sound on phone and PC', () => {
    const phone = buildExactAlarms(input({ dailyRhythmPlan: fasting })).find((a) => a.id === 'suhoor_2026-01-01')!;
    const triggerTaskAlert = vi.fn<(...args: unknown[]) => boolean>(() => true);
    checkSuhoorReminder(
      {
        quietMode: 'normal', activeSanctuary: { type: 'sleep' }, prayers, dailyRhythmPlan: fasting,
        lifeProfile: input().lifeProfile, firedReminderKeysRef: { current: new Set<string>() }, triggerTaskAlert,
      } as unknown as UseRemindersEffectParams,
      { todayIso: '2026-01-01', todayW: 4, canFireScheduled: () => true } as ReminderCheckCtx,
    );
    const [emoji, , options] = triggerTaskAlert.mock.calls[0] as [string, string, Record<string, string>];
    expect(phone.title).toBe(`${emoji} ${options.displayTitle}`);
    expect(phone.title).toBe('🌙 منبه السحور');
    expect(options.sourceLabel).toBe(phone.sourceLabel);
    expect(options.soundFamily).toBe(phone.soundFamily);
  });

  it('labels wake, nap, sleep and sun alarms by their real category', () => {
    const session = {
      id: 'morning', enabled: true, labelAr: 'شمس الصباح', emoji: '🌅', descAr: 'وصف', startMinutes: 375,
      endMinutes: 395, windowEndMinutes: 435, alertMinutes: 375, durationMinutes: 20, leadMinutes: 0,
    } as unknown as BuildExactAlarmsInput['sunlightSessions'][number];
    const alarms = buildExactAlarms(input({
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true },
      dailyRhythmPlan: { ...plan, qailulahStartMin: 780, qailulahDurationMin: 20 },
      sunlightSettings: { enabled: true } as BuildExactAlarmsInput['sunlightSettings'],
      sunlightSessions: [session],
    }));
    const label = (prefix: string) => alarms.find((a) => a.id.startsWith(prefix))?.sourceLabel;
    expect(label('wake_')).toBe('منبه الاستيقاظ');
    expect(label('sleep_nap_wake_')).toBe('منبه القيلولة');
    expect(label('sleep_2026')).toBe('منبه النوم');
    expect(label('sunlight_start_')).toBe('ضوء الشمس');
  });
});
