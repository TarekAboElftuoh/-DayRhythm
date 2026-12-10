import type { DailyRhythmPlan, DynamicHabit, PrayerTimeItem, ScheduleBlock } from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { DEFAULT_LIFE_PROFILE } from '../engines/rhythm/constants';
import type { BuildExactAlarmsInput } from './buildExactAlarms';

const prayer = (id: string, adhanMinutes: number) =>
  ({ id, adhanMinutes, alarmMinutes: adhanMinutes, isObligatory: false, nameAr: id, emojiPair: '🕌' }) as unknown as PrayerTimeItem;
export const prayers = [prayer('fajr', 270), prayer('sunrise', 360), prayer('dhuhr', 720), prayer('asr', 915), prayer('maghrib', 1080), prayer('isha', 1170)];
export const plan = {
  wakeMin: 300, bedtimeMin: 1380, dayStartMin: 300, sunriseMin: 360, maghribMin: 1080,
  qailulahStartMin: null, qailulahDurationMin: 0, isFastingToday: false, hydrationSlots: [], cupSizeMl: 250,
} as unknown as DailyRhythmPlan;

export const session = (leadMinutes: number): ComputedSunlightSession =>
  ({
    id: 'morning', enabled: true, labelAr: 'شمس الصباح', emoji: '🌅', descAr: 'وصف', startMinutes: 375, endMinutes: 395,
    windowEndMinutes: 435, alertMinutes: 375 - leadMinutes, durationMinutes: 20, leadMinutes, isCloudBlocked: false,
    cloudNoteAr: null, canSnooze: true,
  }) as unknown as ComputedSunlightSession;

export const habit: DynamicHabit = {
  id: 'h1', title: '🧘 تأمل', status: 'active', anchor: 'sun-morning', durationMin: 15, completedDates: [],
} as unknown as DynamicHabit;

export const sunBlock = {
  id: 'sunlight_morning', emojiPair: '🌅', categoryAr: 'شمس الصباح', startMin: 375, durationMin: 20, isAnchor: true,
  completed: false, deleted: false, source: 'offline',
} as unknown as ScheduleBlock;

export const input = (over: Partial<BuildExactAlarmsInput> = {}): BuildExactAlarmsInput => ({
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
  habits: [habit],
  resolvedHabits: [],
  ...over,
});
