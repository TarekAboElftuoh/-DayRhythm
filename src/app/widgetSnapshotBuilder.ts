import type {
  DailyRhythmPlan, DayTask, PrayerTimeItem, ResolvedHabitPlacement, ScheduleBlock, TaskPriority,
} from '../types/dayrhythm';
import { formatMinutes12h, formatTime24To12h, getNowMinutesInTimeZone } from '../engines/prayerEngine';
import { zonedMinuteToEpochMs } from '../engines/rhythm/zonedAlarmTime';
import { resolveBlockDisplayInfo, splitLeadingEmoji } from '../services/api/blockDisplay';
import { resolveSolarMinutes } from './autoSunThemeStore';

export type ObligatoryPrayerId = 'fajr' | 'dhuhr' | 'asr' | 'maghrib' | 'isha';

export interface WidgetSubtaskItem { id: string; title: string; done: boolean }

export interface WidgetTaskItem {
  id: string; title: string; emoji?: string; completed: boolean; priority: TaskPriority;
  listId: string; isToday: boolean; dueDate?: string; scheduledDate?: string;
  scheduledTime?: string; time12h?: string; durationMin?: number;
  subtasks: WidgetSubtaskItem[]; doneSubtasks: number; totalSubtasks: number;
}

export interface WidgetHabitItem {
  id: string; title: string; emoji: string; completed: boolean;
  startMin: number | null; time12h: string; durationMin: number; labelAr?: string;
}

export interface WidgetTimelineItem {
  id: string; kind: 'event' | 'prayer' | 'habit' | 'task' | 'creative';
  title: string; emoji: string; startMin: number; durationMin: number;
  startEpochMs: number; endEpochMs: number; time12h: string; completed: boolean; isNow: boolean;
}

export interface WidgetNowCard {
  title: string; subtitle: string; emoji: string; kind: string;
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
}

export interface WidgetCapsuleLike {
  emoji: string; title: string; statusLabel: string; sourceKind: string;
  isNow: boolean; targetEpochMs: number; durationSeconds: number;
  upcomingQueue?: ReadonlyArray<{ clockLabel?: string }>;
}

export interface BuildWidgetSnapshotInput {
  nowMs?: number; todayIso: string; timeZone: string; sunMode: boolean; autoSun: boolean;
  prayers: readonly PrayerTimeItem[];
  dailyRhythmPlan: Pick<DailyRhythmPlan, 'bedtimeMin' | 'bedtimeAbsMin' | 'sunriseMin' | 'maghribMin'>;
  tasks: readonly DayTask[];
  resolvedHabits: readonly ResolvedHabitPlacement[];
  liveBlocks: readonly ScheduleBlock[];
  capsuleTimerState?: WidgetCapsuleLike | null;
}

const PRIORITY_RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

function parseHhMm(hhmm?: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? h * 60 + min : null;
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

  const tasks: WidgetTaskItem[] = input.tasks
    .filter((t) => !t.deleted)
    .map((t) => {
      const subtasks = (t.subtasks ?? []).map((s) => ({ id: s.id, title: s.title, done: Boolean(s.done) }));
      const isToday = t.scheduledDate === todayIso || t.dueDate === todayIso;
      return {
        id: t.id, title: t.title, ...(t.emoji ? { emoji: t.emoji } : {}),
        completed: Boolean(t.completed), priority: t.priority, listId: t.listId, isToday,
        ...(t.dueDate ? { dueDate: t.dueDate } : {}),
        ...(t.scheduledDate ? { scheduledDate: t.scheduledDate } : {}),
        ...(t.scheduledTime ? { scheduledTime: t.scheduledTime, time12h: formatTime24To12h(t.scheduledTime, 'ar') } : {}),
        ...(typeof t.durationMin === 'number' ? { durationMin: t.durationMin } : {}),
        subtasks, doneSubtasks: subtasks.filter((s) => s.done).length, totalSubtasks: subtasks.length,
      };
    })
    .sort((a, b) => {
      if (a.completed !== b.completed) return a.completed ? 1 : -1;
      if (a.isToday !== b.isToday) return a.isToday ? -1 : 1;
      if (PRIORITY_RANK[a.priority] !== PRIORITY_RANK[b.priority]) return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      const aMin = parseHhMm(a.scheduledTime) ?? 9999;
      const bMin = parseHhMm(b.scheduledTime) ?? 9999;
      return aMin !== bMin ? aMin - bMin : a.id.localeCompare(b.id);
    });

  const habits: WidgetHabitItem[] = input.resolvedHabits
    .filter((r) => r.dueToday && r.habit.status === 'active')
    .map((r) => {
      const { emoji, cleanTitle } = splitLeadingEmoji(r.habit.title, '✨');
      const startMin = r.slot ? r.slot.startMin : null;
      return {
        id: r.habit.id, title: cleanTitle || r.habit.title, emoji,
        completed: r.completedToday || r.habit.completedDates.includes(todayIso),
        startMin, time12h: startMin !== null ? formatMinutes12h(startMin, 'ar') : (r.labelAr ?? ''),
        durationMin: r.habit.durationMin, ...(r.labelAr ? { labelAr: r.labelAr } : {}),
      };
    })
    .sort((a, b) => (a.startMin ?? 9999) - (b.startMin ?? 9999) || a.title.localeCompare(b.title));

  const seenHabitIds = new Set<string>();
  const timeline: WidgetTimelineItem[] = [];
  const pushItem = (item: Omit<WidgetTimelineItem, 'isNow'>) => {
    if (item.startEpochMs >= sleepEpochMs) return;
    const boundedEnd = Math.min(item.endEpochMs, sleepEpochMs);
    if (!(boundedEnd > nowMs || (boundedEnd === item.startEpochMs && item.startEpochMs >= nowMs))) return;
    timeline.push({ ...item, endEpochMs: boundedEnd, isNow: item.startEpochMs <= nowMs && (boundedEnd > nowMs || item.startEpochMs === nowMs) });
  };

  for (const b of input.liveBlocks) {
    if (b.deleted || b.isAllDay || (b.dateIso && b.dateIso !== todayIso)) continue;
    if (b.id.startsWith('habit_')) seenHabitIds.add(b.id.slice(6));
    const display = resolveBlockDisplayInfo(b);
    const kind = b.source === 'prayer' ? 'prayer' : b.source === 'creative' ? 'creative' : b.id.startsWith('habit_') ? 'habit' : 'event';
    pushItem({
      id: b.id, kind, title: display.title || b.categoryAr, emoji: display.emojiOnly || '📅',
      startMin: b.startMin, durationMin: Math.max(0, b.durationMin),
      startEpochMs: zonedMinuteToEpochMs(todayIso, b.startMin, timeZone),
      endEpochMs: zonedMinuteToEpochMs(todayIso, b.startMin + Math.max(0, b.durationMin), timeZone),
      time12h: formatMinutes12h(b.startMin, 'ar'), completed: Boolean(b.completed),
    });
  }

  for (const r of input.resolvedHabits) {
    if (!r.dueToday || r.habit.status !== 'active' || !r.slot || seenHabitIds.has(r.habit.id)) continue;
    const { emoji, cleanTitle } = splitLeadingEmoji(r.habit.title, '✨');
    pushItem({
      id: `habit_${r.habit.id}`, kind: 'habit', title: cleanTitle || r.habit.title, emoji,
      startMin: r.slot.startMin, durationMin: Math.max(0, r.slot.endMin - r.slot.startMin),
      startEpochMs: zonedMinuteToEpochMs(todayIso, r.slot.startMin, timeZone),
      endEpochMs: zonedMinuteToEpochMs(todayIso, r.slot.endMin, timeZone),
      time12h: formatMinutes12h(r.slot.startMin, 'ar'),
      completed: r.completedToday || r.habit.completedDates.includes(todayIso),
    });
  }

  for (const t of input.tasks) {
    if (t.deleted || t.scheduledDate !== todayIso || t.gridVisibility === 'hidden') continue;
    const startMin = parseHhMm(t.scheduledTime);
    if (startMin === null) continue;
    const durationMin = Math.max(0, t.durationMin ?? 0);
    pushItem({
      id: `task_${t.id}`, kind: 'task', title: t.title, emoji: t.emoji || '☑️', startMin, durationMin,
      startEpochMs: zonedMinuteToEpochMs(todayIso, startMin, timeZone),
      endEpochMs: zonedMinuteToEpochMs(todayIso, startMin + durationMin, timeZone),
      time12h: formatMinutes12h(startMin, 'ar'), completed: Boolean(t.completed),
    });
  }

  timeline.sort((a, b) => a.startEpochMs - b.startEpochMs || a.endEpochMs - b.endEpochMs || a.id.localeCompare(b.id));

  const obligatory = input.prayers.filter(isObligatoryPrayer);
  const nextPrayerId = obligatory.find((p) => p.adhanMinutes >= nowMin)?.id ?? obligatory[0]?.id ?? null;
  const prayers: WidgetPrayerItem[] = obligatory.map((p) => ({
    id: p.id, nameAr: p.nameAr, adhanMinutes: p.adhanMinutes,
    epochMs: zonedMinuteToEpochMs(todayIso, p.adhanMinutes, timeZone),
    time12h: formatMinutes12h(p.adhanMinutes, 'ar'),
    isNext: p.id === nextPrayerId, isPassed: p.adhanMinutes < nowMin,
  }));

  const cap = input.capsuleTimerState;
  const nowCard: WidgetNowCard | null = cap && cap.sourceKind !== 'none' && cap.title
    ? {
        title: cap.title, subtitle: cap.statusLabel, emoji: cap.emoji, kind: cap.sourceKind,
        isNow: cap.isNow, targetEpochMs: cap.targetEpochMs, durationMin: Math.round((cap.durationSeconds || 0) / 60),
        time12h: cap.upcomingQueue?.[0]?.clockLabel
          || (cap.targetEpochMs > 0 ? formatMinutes12h(getNowMinutesInTimeZone(timeZone, new Date(cap.targetEpochMs)), 'ar') : ''),
      }
    : timeline[0]
      ? {
          title: timeline[0].title, subtitle: timeline[0].isNow ? 'جارٍ الآن' : timeline[0].time12h,
          emoji: timeline[0].emoji, kind: timeline[0].kind, isNow: timeline[0].isNow, time12h: timeline[0].time12h,
          targetEpochMs: timeline[0].isNow ? timeline[0].endEpochMs : timeline[0].startEpochMs, durationMin: timeline[0].durationMin,
        }
      : prayers.length > 0
        ? (() => {
            const p = prayers.find((x) => x.isNext) ?? prayers[0];
            return { title: p.nameAr, subtitle: p.time12h, emoji: '🕌', kind: 'prayer', isNow: false, time12h: p.time12h, targetEpochMs: p.epochMs, durationMin: 0 };
          })()
        : null;

  return {
    v: 1, generatedAtMs: nowMs, todayIso, timeZone, theme: sunMode ? 'sun' : 'dark', autoSun,
    sunriseEpochMs, maghribEpochMs, sleepEpochMs, tasks, habits, timeline, nowCard, prayers,
  };
}

export function widgetSnapshotSignature(snapshot: WidgetSnapshotV1): string {
  return JSON.stringify({ ...snapshot, generatedAtMs: 0 });
}
