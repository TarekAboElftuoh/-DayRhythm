import { resolvePrayerWindows } from '../engines/prayer/prayerWindows';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import type {
  DailyRhythmPlan, DayTask, LifeProfile, MedicationItem, PrayerTimeItem, ResolvedHabitPlacement, ScheduleBlock, TaskPriority, TravelState,
} from '../types/dayrhythm';
import type { HabitPause, HabitPauseKind, HabitWidgetState } from '../types/rhythm/waveOne';
import type { WidgetHydrationSummary, WidgetNextDoseSummary } from '../types/rhythm/waveTwo';
import { formatMinutes12h, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import { resolveSolarMinutes } from './autoSunThemeStore';
import { deriveWidgetNextDose } from './widgetSnapshotHealth';
import {
  buildWidgetHabits, buildWidgetHydration, buildWidgetNextDose,
  buildWidgetTasks, buildWidgetTimeline, withEmojiKey, type WidgetNextDoseInput,
} from './widgetSnapshotItems';
import { habitPauseForPlan } from '../engines/rhythm/habitPause';

export type ObligatoryPrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface WidgetSubtaskItem { id: string; title: string; done: boolean }

export interface WidgetTaskItem {
  id: string; title: string; emoji?: string; emojiKey?: string; completed: boolean; priority: TaskPriority;
  listId: string; isToday: boolean; dueDate?: string; scheduledDate?: string;
  scheduledTime?: string; time12h?: string; durationMin?: number;
  subtasks: WidgetSubtaskItem[]; doneSubtasks: number; totalSubtasks: number;
}

export interface WidgetHabitItem {
  id: string; title: string; emoji: string; emojiKey?: string; completed: boolean;
  state: HabitWidgetState; pauseKind?: HabitPauseKind;
  startMin: number | null; time12h: string; durationMin: number; labelAr?: string;
}

export interface WidgetTimelineItem {
  id: string; kind: 'event' | 'prayer' | 'habit' | 'task' | 'creative';
  title: string; emoji: string; emojiKey?: string; startMin: number; durationMin: number;
  startEpochMs: number; endEpochMs: number; time12h: string; completed: boolean; isNow: boolean;
}

export interface WidgetNowCard {
  title: string; subtitle: string; emoji: string; emojiKey?: string; kind: string;
  isNow: boolean; time12h: string; targetEpochMs: number; durationMin: number;
}

export interface WidgetPrayerItem {
  id: ObligatoryPrayerId; nameAr: string; adhanMinutes: number;
  epochMs: number; time12h: string; isNext: boolean; isPassed: boolean;
}

export interface WidgetSnapshotV1 {
  v: 1; generatedAtMs: number; todayIso: string; timeZone: string;
  theme: 'sun' | 'dark'; autoSun: boolean;
  sunriseEpochMs: number; maghribEpochMs: number; sleepEpochMs: number;
  tasks: WidgetTaskItem[]; habits: WidgetHabitItem[];
  timeline: WidgetTimelineItem[]; nowCard: WidgetNowCard | null; prayers: WidgetPrayerItem[];
  hydration?: WidgetHydrationSummary; nextDose?: WidgetNextDoseSummary | null;
}

export interface WidgetCapsuleLike {
  emoji: string; title: string; statusLabel: string; sourceKind: string;
  isNow: boolean; targetEpochMs: number; durationSeconds: number;
  upcomingQueue?: ReadonlyArray<{ clockLabel?: string }>;
}

export interface BuildWidgetSnapshotInput {
  nowMs?: number; todayIso: string; timeZone: string; sunMode: boolean; autoSun: boolean;
  prayers: readonly PrayerTimeItem[];
  dailyRhythmPlan: Pick<DailyRhythmPlan, 'bedtimeMin' | 'bedtimeAbsMin' | 'sunriseMin' | 'maghribMin'>
    & Partial<Pick<DailyRhythmPlan, 'isFastingToday' | 'dayStartMin' | 'todaySuhoorStartMin' | 'fastingPauseLiftedIso'>> & { habitPause?: HabitPause };
  tasks: readonly DayTask[];
  /** What the app put on today's schedule. Without it the timeline falls back to the stored times. */
  timedTasks?: readonly TimedDayTask[];
  resolvedHabits: readonly ResolvedHabitPlacement[];
  liveBlocks: readonly ScheduleBlock[];
  capsuleTimerState?: WidgetCapsuleLike | null;
  hydration?: { count: number; goal: number; dateIso?: string } | null;
  nextDose?: WidgetNextDoseInput | null;
  medications?: readonly MedicationItem[];
  lifeProfile?: LifeProfile;
  travelState?: TravelState;
}

function isObligatoryPrayer(p: PrayerTimeItem): p is PrayerTimeItem & { id: ObligatoryPrayerId } {
  return p.isObligatory && p.id !== 'sunrise';
}

function resolveSleepEpochMs(
  todayIso: string, timeZone: string, nowMin: number, sunriseMin: number,
  plan: Pick<DailyRhythmPlan, 'bedtimeMin' | 'bedtimeAbsMin'>,
): number {
  const abs = plan.bedtimeAbsMin;
  const sleepMin = typeof abs === 'number' && Number.isFinite(abs)
    ? abs
    : plan.bedtimeMin < sunriseMin && nowMin >= plan.bedtimeMin ? plan.bedtimeMin + 1440 : plan.bedtimeMin;
  return zonedMinuteToEpochMs(todayIso, sleepMin, timeZone);
}

export function buildWidgetSnapshot(input: BuildWidgetSnapshotInput): WidgetSnapshotV1 {
  const nowMs = input.nowMs ?? Date.now();
  const { todayIso, timeZone, sunMode, autoSun, dailyRhythmPlan } = input;
  const nowMin = getNowMinutesInTimeZone(timeZone, new Date(nowMs));
  const { sunriseMin, maghribMin } = resolveSolarMinutes(input.prayers, dailyRhythmPlan);
  const sunriseEpochMs = zonedMinuteToEpochMs(todayIso, sunriseMin, timeZone);
  const maghribEpochMs = zonedMinuteToEpochMs(todayIso, maghribMin, timeZone);
  const sleepEpochMs = resolveSleepEpochMs(todayIso, timeZone, nowMin, sunriseMin, dailyRhythmPlan);

  const tasks = buildWidgetTasks(input.tasks, todayIso);
  const habitPause = dailyRhythmPlan.habitPause
    ?? habitPauseForPlan(input.lifeProfile?.habitPause, dailyRhythmPlan, todayIso) ?? undefined;
  const habits = buildWidgetHabits(input.resolvedHabits, todayIso, habitPause, dailyRhythmPlan.isFastingToday);
  const neutralHabitIds = new Set(habits.filter((h) => h.state === 'paused' || h.state === 'skipped').map((h) => h.id));
  const timeline = buildWidgetTimeline({
    liveBlocks: input.liveBlocks, resolvedHabits: input.resolvedHabits,
    tasks: input.tasks, timedTasks: input.timedTasks, todayIso, timeZone, nowMs, sleepEpochMs, neutralHabitIds,
  });

  const obligatory = input.prayers.filter(isObligatoryPrayer);
  // An Isha after midnight is tonight's once last night's has passed.
  const minuteOf = new Map(resolvePrayerWindows(obligatory, input.lifeProfile, undefined)
    .map((w) => [w.prayer.id, w.startMin >= 1440 && w.prayer.adhanMinutes >= nowMin ? w.prayer.adhanMinutes : w.startMin]));
  const ahead = obligatory.filter((p) => minuteOf.get(p.id)! >= nowMin).sort((a, b) => minuteOf.get(a.id)! - minuteOf.get(b.id)!);
  const nextPrayerId = ahead[0]?.id ?? obligatory[0]?.id ?? null;
  const prayers: WidgetPrayerItem[] = obligatory.map((p) => ({
    id: p.id, nameAr: p.nameAr, adhanMinutes: p.adhanMinutes,
    epochMs: zonedMinuteToEpochMs(todayIso, minuteOf.get(p.id)!, timeZone),
    time12h: formatMinutes12h(p.adhanMinutes, 'ar'),
    isNext: p.id === nextPrayerId, isPassed: minuteOf.get(p.id)! < nowMin,
  }));

  const cap = input.capsuleTimerState;
  const nowCard: WidgetNowCard | null = cap && cap.sourceKind !== 'none' && cap.title
    ? {
        title: cap.sourceKind === 'medication' ? 'موعد جرعة' : cap.title, subtitle: cap.statusLabel, emoji: cap.emoji, ...withEmojiKey(cap.emoji), kind: cap.sourceKind,
        isNow: cap.isNow, targetEpochMs: cap.targetEpochMs, durationMin: Math.round((cap.durationSeconds || 0) / 60),
        time12h: cap.upcomingQueue?.[0]?.clockLabel
          || (cap.targetEpochMs > 0 ? formatMinutes12h(getNowMinutesInTimeZone(timeZone, new Date(cap.targetEpochMs)), 'ar') : ''),
      }
    : timeline[0]
      ? {
          title: timeline[0].title, subtitle: timeline[0].isNow ? 'جارٍ الآن' : timeline[0].time12h,
          emoji: timeline[0].emoji, ...withEmojiKey(timeline[0].emoji), kind: timeline[0].kind,
          isNow: timeline[0].isNow, time12h: timeline[0].time12h,
          targetEpochMs: timeline[0].isNow ? timeline[0].endEpochMs : timeline[0].startEpochMs, durationMin: timeline[0].durationMin,
        }
      : prayers.length > 0
        ? (() => {
            const p = prayers.find((x) => x.isNext) ?? prayers[0];
            return {
              title: p.nameAr, subtitle: p.time12h, emoji: '🕌', ...withEmojiKey('🕌'),
              kind: 'prayer', isNow: false, time12h: p.time12h, targetEpochMs: p.epochMs, durationMin: 0,
            };
          })()
        : null;

  const nextDose = input.nextDose !== undefined
    ? buildWidgetNextDose(input.nextDose, todayIso)
    : input.medications
      ? deriveWidgetNextDose({
          medications: input.medications, prayers: input.prayers, dailyRhythmPlan,
          lifeProfile: input.lifeProfile, travelState: input.travelState, todayIso, timeZone, nowMs,
        })
      : null;

  return {
    v: 1, generatedAtMs: nowMs, todayIso, timeZone, theme: sunMode ? 'sun' : 'dark', autoSun,
    sunriseEpochMs, maghribEpochMs, sleepEpochMs, tasks, habits, timeline, nowCard, prayers,
    hydration: buildWidgetHydration(input.hydration, todayIso),
    nextDose,
  };
}

export function widgetSnapshotSignature(snapshot: WidgetSnapshotV1): string {
  return JSON.stringify({ ...snapshot, generatedAtMs: 0 });
}
