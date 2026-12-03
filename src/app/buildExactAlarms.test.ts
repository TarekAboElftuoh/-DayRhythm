import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, MedicationItem, PrayerTimeItem, ScheduleBlock } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';

vi.mock('../engines/trueClock', () => ({ trueNowMs: () => Date.UTC(2026, 0, 1, 0, 0, 0) }));
vi.mock('../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));
vi.mock('../utils/appHelpers', () => ({ extractTaskTimeMinutesForToday: () => null }));

import { buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
import { EMOJI_TO_SOUND_FAMILY } from '../engines/audio/soundRegistry';

const prayer = (id: string, adhanMinutes: number) =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes, isObligatory: false, nameAr: id, emojiPair: '🕌' }) as unknown as PrayerTimeItem;
const prayers = [prayer('fajr', 270), prayer('sunrise', 360), prayer('dhuhr', 720), prayer('asr', 915), prayer('maghrib', 1080), prayer('isha', 1170)];
const plan = {
  wakeMin: 300, bedtimeMin: 1380, dayStartMin: 300, sunriseMin: 360, maghribMin: 1080,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false, hydrationSlots: [], cupSizeMl: 250,
} as unknown as DailyRhythmPlan;

const session = (leadMinutes: number): ComputedSunlightSession =>
  ({
    id: 'morning', enabled: true, labelAr: 'شمس الصباح', emoji: '🌅', descAr: 'وصف', startMinutes: 375, endMinutes: 395,
    windowEndMinutes: 435, alertMinutes: 375 - leadMinutes, durationMinutes: 20, leadMinutes, isCloudBlocked: false,
    cloudNoteAr: null, canSnooze: true,
  }) as unknown as ComputedSunlightSession;

const habit: DynamicHabit = {
  id: 'h1', title: '🧘 تأمل', status: 'active', anchor: 'sun-morning', durationMin: 15, completedDates: [],
} as unknown as DynamicHabit;

const sunBlock = {
  id: 'sunlight_morning', emojiPair: '🌅', categoryAr: 'شمس الصباح', startMin: 375, durationMin: 20, isAnchor: true,
  completed: false, deleted: false, source: 'offline',
} as unknown as ScheduleBlock;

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
  includePrayerAnchors: false,
  prayers,
  sunlightSettings: { enabled: true } as BuildExactAlarmsInput['sunlightSettings'],
  sunlightSessions: [session(5)],
  waterRemindersEnabled: false,
  hydrationToday: undefined,
  targetCups: 8,
  travelState: { active: false } as BuildExactAlarmsInput['travelState'],
  medications: [],
  liveBlocks: [sunBlock],
  googleTasks: [],
  habits: [habit],
  resolvedHabits: [],
  ...over,
});

describe('buildExactAlarms — sun-habit fusion', () => {
  beforeEach(() => vi.clearAllMocks());

  it('emits ONE fused alarm with fusion payload, no plain habit alarm, no duplicate sun block event', () => {
    const alarms = buildExactAlarms(input());
    const fused = alarms.filter((a) => a.habitId === 'h1');
    expect(fused).toHaveLength(1);
    expect(fused[0]).toMatchObject({
      kind: 'event', secondaryEmoji: '🌅', soundFamily: 'sunrise',
      primaryColorHex: expect.stringMatching(/^#/), secondaryColorHex: expect.stringMatching(/^#/),
    });
    expect(fused[0].fusedDescriptionAr).toContain('تأمل');
    expect(alarms.filter((a) => a.id.startsWith('habit_'))).toHaveLength(1);
    expect(alarms.some((a) => a.id.startsWith('event_') && a.id.includes('sunlight_morning'))).toBe(false);
  });

  it.each([0, 5])('replaces the sun start alarm (lead %i) with the fused one and keeps the end', (lead) => {
    const ids = buildExactAlarms(input({ sunlightSessions: [session(lead)] })).map((a) => a.id);
    expect(ids).not.toContain('sunlight_start_2026-01-01_morning');
    expect(ids).toContain('sunlight_end_2026-01-01_morning');
  });

  it('merges a sunrise-light habit into the sunrise card at the session start', () => {
    const alarms = buildExactAlarms(input({ habits: [{ ...habit, anchor: 'sunrise-light' }] }));
    expect(alarms.filter((a) => a.habitId === 'h1')).toMatchObject([
      { occurrenceKey: 'habit_h1_2026-01-01_375', soundFamily: 'sunrise', triggerAtMs: Date.UTC(2026, 0, 1, 6, 15) },
    ]);
    expect(alarms.some((a) => a.id.startsWith('sunlight_start_'))).toBe(false);
  });

  it('does not fuse when sunlight is disabled: plain habit alarm without fusion fields', () => {
    const alarms = buildExactAlarms(input({ sunlightSettings: { enabled: false } as BuildExactAlarmsInput['sunlightSettings'] }));
    const habitAlarm = alarms.find((a) => a.id.startsWith('habit_'));
    expect(habitAlarm?.kind).toBe('habit');
    expect(habitAlarm?.habitId).toBeUndefined();
    expect(habitAlarm?.secondaryEmoji).toBeUndefined();
  });
});

describe('buildExactAlarms — timed DayTasks', () => {
  const [emoji] = Object.keys(EMOJI_TO_SOUND_FAMILY);
  const dt = (id: string, startMin: number, completed = false) => ({ id, title: 'مهمة', emoji, startMin, completed });
  const dayAlarms = (over: Partial<BuildExactAlarmsInput>) =>
    buildExactAlarms(input({ habits: [], liveBlocks: [], sunlightSessions: [], ...over })).filter((a) => a.id.startsWith('daytask_'));

  it('emits a daytask_ alarm with the emoji sound family and no Google taskId', () => {
    const [a] = dayAlarms({ dayTasks: [dt('t_1', 600)] });
    expect(a.id).toBe('daytask_2026-01-01_t_1_600');
    expect(a.kind).toBe('task');
    expect(a.soundFamily).toBe(EMOJI_TO_SOUND_FAMILY[emoji]);
    expect(a).not.toHaveProperty('taskId');
  });

  it('excludes completed and past tasks', () => {
    // fixed clock = 00:00 UTC, so startMin 0 is not in the future
    expect(dayAlarms({ dayTasks: [dt('done', 600, true), dt('past', 0)] })).toEqual([]);
  });

  it('respects low-energy day', () => {
    expect(dayAlarms({ dayTasks: [dt('t_1', 600)], lowEnergyActive: true })).toEqual([]);
  });
});

describe('buildExactAlarms — sleep and suhoor', () => {
  it('queues the bedtime alarm even with the wake alarm off, with the sleep sound', () => {
    const sleep = buildExactAlarms(input()).find((a) => a.id.startsWith('sleep_'));
    expect(sleep).toMatchObject({ id: 'sleep_2026-01-01', soundFamily: 'sleep' });
  });

  it('queues suhoor at Fajr minus the lead on fasting days only', () => {
    expect(buildExactAlarms(input()).some((a) => a.id.startsWith('suhoor_'))).toBe(false);
    const fasting = buildExactAlarms(input({ dailyRhythmPlan: { ...plan, isFastingToday: true } }));
    expect(fasting.find((a) => a.id === 'suhoor_2026-01-01')).toMatchObject({ soundFamily: 'wake' });
  });
});

describe('buildExactAlarms — unified wake and suhoor', () => {
  const withWake = (planOver: Partial<DailyRhythmPlan>, lead = 90) =>
    buildExactAlarms(input({
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true, suhoorLeadMinutes: lead },
      dailyRhythmPlan: { ...plan, ...planOver },
    })).filter((a) => a.id.startsWith('wake_') || a.id.startsWith('suhoor_'));

  it.each([75, 90])('emits one combined alarm at Fajr - %i', (lead) => {
    const start = 270 - lead;
    const alarms = withWake({ isFastingToday: true, dayStartMin: start, todaySuhoorStartMin: start }, lead);
    expect(alarms).toHaveLength(1);
    expect(alarms[0]).toMatchObject({ id: 'wake_2026-01-01', triggerAtMs: Date.UTC(2026, 0, 1, 0, start), soundFamily: 'wake' });
    expect(alarms[0].title).toContain('الاستيقاظ والسحور');
  });

  it('rings once when a user wake block sits on the fasting wake minute', () => {
    const wake = { ...sunBlock, id: 'w', categoryAr: 'استيقاظ الصباح', startMin: 180 };
    const alarms = buildExactAlarms(input({
      lifeProfile: { ...DEFAULT_LIFE_PROFILE, enableWakeAlarm: true, suhoorLeadMinutes: 90 },
      dailyRhythmPlan: { ...plan, isFastingToday: true, dayStartMin: 180, todaySuhoorStartMin: 180 },
      liveBlocks: [wake], habits: [], sunlightSessions: [],
    }));
    const onMinute = alarms.filter((a) => a.triggerAtMs === Date.UTC(2026, 0, 1, 3, 0));
    expect(onMinute.map((a) => a.id)).toEqual(['wake_2026-01-01']);
  });

  it("rolls a passed wake to tomorrow's own Suhoor minute and title", () => {
    const [a, ...rest] = withWake({ dayStartMin: 0, wakeMin: 180, suhoorStartMin: 180 });
    expect(rest).toEqual([]);
    expect(a).toMatchObject({ id: 'wake_2026-01-02', triggerAtMs: Date.UTC(2026, 0, 2, 3, 0) });
    expect(a.title).toContain('الاستيقاظ والسحور');
  });

  it('rolls to a plain wake when tomorrow is not a fast', () => {
    const [a] = withWake({ isFastingToday: true, dayStartMin: 0, todaySuhoorStartMin: 0, wakeMin: 255, suhoorStartMin: null });
    expect(a.triggerAtMs).toBe(Date.UTC(2026, 0, 2, 4, 15));
    expect(a.title).not.toContain('السحور');
  });
});

describe('buildExactAlarms — medications', () => {
  const med = (over: Partial<MedicationItem> = {}): MedicationItem => ({
    id: 'm', name: 'دواء', time24: '08:00', times24: ['08:00'], doseNote: '', takenDateKey: '', calendarEventId: '', ...over,
  });
  const medAlarms = (medications: MedicationItem[], over: Partial<BuildExactAlarmsInput> = {}) =>
    buildExactAlarms(input({ habits: [], liveBlocks: [], sunlightSessions: [], medications, ...over })).filter((a) => a.kind === 'medication');

  it('never drops a dose inside sleep: it vibrates only, while daytime doses ring', () => {
    const alarms = medAlarms([med({ times24: ['02:00', '08:00', '23:30'] })]);
    expect(alarms.map((a) => [a.doseTime24, Boolean(a.muted)])).toEqual([['02:00', true], ['08:00', false], ['23:30', true]]);
  });

  it('a sleep dose rings normally after the user overrides the sleep silence', () => {
    expect(medAlarms([med({ times24: ['02:00'] })], { sanctuaryOverrideUntilMs: Date.UTC(2026, 0, 2) })[0].muted).toBeUndefined();
  });

  it("a Suhoor dose rings aloud even when tonight's wake time is later than it", () => {
    const fasting = { ...plan, isFastingToday: true, dayStartMin: 180, todaySuhoorStartMin: 180, wakeMin: 300 };
    const [a] = medAlarms([med({ fastingPolicy: 'before-fajr' })], { dailyRhythmPlan: fasting });
    expect(a.triggerAtMs).toBe(Date.UTC(2026, 0, 1, 4, 15));
    expect(a.muted).toBeUndefined();
  });

  it('iftar rings after the Maghrib window; colliding doses get unique ids', () => {
    const fasting = { ...plan, isFastingToday: true, dayStartMin: 180, todaySuhoorStartMin: 180 };
    const alarms = medAlarms([med({ times24: ['13:00', '15:00'], fastingPolicy: 'after-maghrib' })], { dailyRhythmPlan: fasting });
    expect(alarms.map((a) => a.triggerAtMs)).toEqual([Date.UTC(2026, 0, 1, 18, 25), Date.UTC(2026, 0, 1, 18, 25)]);
    expect(alarms.map((a) => a.id)).toEqual(['med_2026-01-01_m_18:25_13:00', 'med_2026-01-01_m_18:25_15:00']);
    expect(new Set(alarms.map((a) => a.occurrenceKey)).size).toBe(2);
    expect(alarms.map((a) => a.doseTime24)).toEqual(['13:00', '15:00']);
  });

  it('follows the shared active rule: course end and travel pause', () => {
    expect(medAlarms([med({ courseEndDate: '2025-12-31', courseEndSource: 'gemini' })])).toEqual([]);
    expect(medAlarms([med({ courseEndDate: '2025-12-31', remainingDoses: 5 })])).toHaveLength(1);
    const travelState = { active: true, deferredMedIds: ['m'] } as BuildExactAlarmsInput['travelState'];
    expect(medAlarms([med()], { travelState })).toEqual([]);
    expect(medAlarms([med()], { travelState: { ...travelState, returnDate: '2026-01-01' } })).toHaveLength(1);
  });

  it("a dose logged to yesterday after midnight leaves today's alarm in place", () => {
    const late = med({ time24: '23:00', times24: ['23:00'], doseLog: { '2025-12-31': ['23:00'] } });
    const [a] = medAlarms([late]);
    expect(a.occurrenceKey).toBe('med_m_2026-01-01_1380');
    expect(medAlarms([{ ...late, doseLog: { '2026-01-01': ['23:00'] } }])).toEqual([]);
  });
});
