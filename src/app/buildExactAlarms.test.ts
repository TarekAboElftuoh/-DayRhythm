import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, DynamicHabit, MedicationItem, PrayerTimeItem, ScheduleBlock } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import { buildHabitMovePatch } from '../engines/rhythm/habitMovePatch';
import { resolveHabitsForDay } from '../engines/rhythm/resolveHabits';
import { trueNowMs } from '../engines/trueClock';

vi.mock('../engines/trueClock', () => ({ trueNowMs: vi.fn(() => Date.UTC(2026, 0, 1, 0, 0, 0)) }));
vi.mock('../services/apiClient', () => ({ cleanCalendarText: (t: string) => t }));
vi.mock('../utils/appHelpers', () => ({ extractTaskTimeMinutesForToday: () => null }));

import { buildExactAlarmBatch, buildExactAlarms, type BuildExactAlarmsInput } from './buildExactAlarms';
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

describe('buildExactAlarms — sun habits and habit ids', () => {
  beforeEach(() => vi.clearAllMocks());

  it('replaces the old habit occurrence after a timeline drag, even at its delivery time', () => {
    const date = '2026-01-01';
    const original: DynamicHabit = { ...habit, fixedTime24: '09:00' };
    const oldTime = Date.UTC(2026, 0, 1, 9);
    const slotKey = `habit_${date}_${habit.id}`;
    const oldId = `${slotKey}_540`;
    const newId = `${slotKey}_555`;
    const batchFor = (selected: DynamicHabit) => {
      const habits = [selected];
      const resolvedHabits = resolveHabitsForDay({ habits, prayers, plan, todayIso: date, timeZone: 'UTC' });
      return buildExactAlarmBatch(input({ habits, resolvedHabits }));
    };
    const moveTo = (startMin: number): DynamicHabit => ({
      ...original,
      ...buildHabitMovePatch(original, 'today', {
        startMin, durationMin: 15, suggestedAnchor: 'duha', mode: 'move',
      }, date, oldTime),
    });
    expect(batchFor(original).alarms.filter((alarm) => alarm.kind === 'habit')).toMatchObject([
      { id: oldId, triggerAtMs: oldTime },
    ]);

    vi.mocked(trueNowMs).mockReturnValueOnce(oldTime);
    const due = batchFor(original);
    expect(due.alarms.some((alarm) => alarm.id === oldId)).toBe(false);
    expect(due.habitSlots).toEqual({ [slotKey]: oldId });

    vi.mocked(trueNowMs).mockReturnValueOnce(oldTime);
    const moved = batchFor(moveTo(555));
    expect(moved.alarms.filter((alarm) => alarm.kind === 'habit')).toMatchObject([
      { id: newId, triggerAtMs: oldTime + 15 * 60_000 },
    ]);
    expect(moved.habitSlots).toEqual({ [slotKey]: newId });

    vi.mocked(trueNowMs).mockReturnValueOnce(oldTime);
    const movedIntoPast = batchFor(moveTo(525));
    expect(movedIntoPast.alarms.filter((alarm) => alarm.kind === 'habit')).toEqual([]);
    expect(movedIntoPast.habitSlots).toEqual({ [slotKey]: `${slotKey}_525` });
  });

  it.each([0, 5])('keeps the sun start and end alarms and their sounds (lead %i) beside the habit alarm', (lead) => {
    const alarms = buildExactAlarms(input({ sunlightSessions: [session(lead)] }));
    expect(alarms.find((a) => a.id === 'sunlight_start_2026-01-01_morning')).toMatchObject({ soundFamily: 'sunrise' });
    expect(alarms.find((a) => a.id === 'sunlight_end_2026-01-01_morning')).toMatchObject({ soundFamily: 'sunlight_end' });
    expect(alarms.filter((a) => a.id.startsWith('habit_'))).toMatchObject([{ kind: 'habit', habitId: 'h1' }]);
    expect(alarms.some((a) => a.id.startsWith('event_') && a.id.includes('sunlight_morning'))).toBe(false);
  });

  it('adds no standalone red-sun or sunset alarm while the Red Sun session is on', () => {
    const ids = (enabled: boolean) => buildExactAlarms(input({
      includePrayerAnchors: true,
      prayers: prayers.map((p) => ({ ...p, isObligatory: p.id === 'maghrib' })),
      sunlightSessions: [{ ...session(0), id: 'evening', enabled, startMinutes: 1050, endMinutes: 1070 }],
    })).map((a) => a.id).filter((id) => id.startsWith('solar_'));
    expect(ids(true)).toEqual([]);
    expect(ids(false)).toHaveLength(2);
  });

  it('sends habitId with every habit alarm and none of the old fused-card fields', () => {
    const habits = [
      habit,
      { ...habit, id: 'h2', anchor: 'sunrise-light' },
      { ...habit, id: 'h3', anchor: 'duha', fixedTime24: '09:00' },
    ] as DynamicHabit[];
    const alarms = buildExactAlarms(input({ habits })).filter((a) => a.id.startsWith('habit_'));
    expect(alarms.map((a) => a.habitId).sort()).toEqual(['h1', 'h2', 'h3']);
    for (const a of alarms) {
      expect(a).not.toHaveProperty('secondaryEmoji');
      expect(a).not.toHaveProperty('fusedDescriptionAr');
    }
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
