import type {
  DailyRhythmPlan,
  DynamicHabit,
  GoogleTaskItem,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  QuietModeType,
  ResolvedHabitPlacement,
  ScheduleBlock,
  SunlightSessionId,
  SunlightSettings,
  TravelState,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { calculateEgyptianPrayerTimes, formatMinutes12h, getNowMinutesInTimeZone, getWeekdayInTimeZone } from '../engines/prayerEngine';
import { buildMedicationAlarmEntries } from '../engines/lifeRhythmEngine';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../engines/rhythm/habitSchedule';
import { resolveSunHabitFusions, toFusionPayload } from '../engines/rhythm/sunHabitFusion';
import { cleanCalendarText } from '../services/apiClient';
import { splitLeadingEmoji } from '../services/api/blockDisplay';
import { trueNowMs } from '../engines/trueClock';
import { extractTaskTimeMinutesForToday } from '../utils/appHelpers';
import { sanitizeEmojis } from './capsuleTextHelpers';
import { resolveHabitFallbackStartMin } from './habitUpcoming';
import { isSoundFamily, resolveSoundFamily, type SoundFamily } from '../engines/audio/soundRegistry';
import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SUN_SESSION_FAMILY: Record<string, SoundFamily> = { morning: 'sunrise', noon: 'noon_sun', evening: 'sunset' };
const KIND_FAMILY: Record<ExactAlarmEntry['kind'], SoundFamily> = {
  prayer: 'prayer', water: 'water', medication: 'medication', event: 'meeting', task: 'general', habit: 'movement',
};

/** Resolved sound family (one of the 15 res/raw families) the native receiver plays for this alarm. */
function resolveAlarmFamily(a: ExactAlarmEntry): SoundFamily {
  if (isSoundFamily(a.soundFamily)) return a.soundFamily;
  if (a.id.startsWith('sunlight_')) return SUN_SESSION_FAMILY[a.id.slice(a.id.lastIndexOf('_') + 1)] ?? 'general';
  if (a.id.startsWith('wake_') || a.id.startsWith('suhoor_')) return 'wake';
  if (a.id.startsWith('solar_')) return 'sunset';
  return KIND_FAMILY[a.kind] ?? 'general';
}

export type PrayerTimeEntry = ReturnType<typeof calculateEgyptianPrayerTimes>[number];

export interface ExactAlarmEntry {
  id: string;
  kind: 'prayer' | 'water' | 'medication' | 'event' | 'task' | 'habit';
  title: string;
  body: string;
  triggerAtMs: number;
  snoozeMinutes: number;
  medicationId?: string;
  doseTime24?: string;
  /** Fused sun-habit alert only: drives the native diagonal two-triangle card + "تم" habit completion. */
  habitId?: string;
  secondaryEmoji?: string;
  primaryColorHex?: string;
  secondaryColorHex?: string;
  fusedDescriptionAr?: string;
  soundFamily?: string;
}

export interface BuildExactAlarmsInput {
  activeTimeZone: string;
  todayCairoIso: string;
  lifeProfile: LifeProfile;
  dailyRhythmPlan: DailyRhythmPlan;
  quietMode: QuietModeType;
  quietUntilTs: number | null;
  adhanOverrideSilent: boolean;
  sanctuaryOverrideUntilMs: number;
  lowEnergyActive: boolean;
  includePrayerAnchors: boolean;
  prayers: PrayerTimeEntry[];
  sunlightSettings: SunlightSettings;
  sunlightSessions: ComputedSunlightSession[];
  waterRemindersEnabled: boolean;
  hydrationToday: HydrationDayLog | undefined;
  targetCups: number;
  travelState: TravelState;
  medications: MedicationItem[];
  liveBlocks: ScheduleBlock[];
  googleTasks: GoogleTaskItem[];
  /** Timed DayTasks for today (selectTimedDayTasksToday). */
  dayTasks?: TimedDayTask[];
  habits?: DynamicHabit[];
  resolvedHabits?: ResolvedHabitPlacement[];
}

export function buildExactAlarms(input: BuildExactAlarmsInput): ExactAlarmEntry[] {
  const nowMs = trueNowMs();
  const nowMinInTz = getNowMinutesInTimeZone(input.activeTimeZone, new Date(nowMs));
  const minuteStartMs = nowMs - (nowMs % 60_000);
  const msForMinuteToday = (targetMin: number) => minuteStartMs + (targetMin - nowMinInTz) * 60_000;
  const todayW = getWeekdayInTimeZone(input.activeTimeZone);
  const snoozeMinutes =
    input.lifeProfile.defaultSnoozeMinutes === 10 || input.lifeProfile.defaultSnoozeMinutes === 15
      ? input.lifeProfile.defaultSnoozeMinutes
      : 5;

  const alarms: ExactAlarmEntry[] = [];
  const sleepDurMin = (input.dailyRhythmPlan.wakeMin - input.dailyRhythmPlan.bedtimeMin + 1440) % 1440;
  const isFullMuteMode = input.quietMode === 'silent_all' || input.quietMode === 'mute_audio';
  const hasFiniteQuietUntil =
    typeof input.quietUntilTs === 'number' && Number.isFinite(input.quietUntilTs) && input.quietUntilTs > 0;
  const isMutedByQuietModeAt = (triggerAtMs: number) => {
    if (!isFullMuteMode) return false;
    if (hasFiniteQuietUntil) return triggerAtMs <= (input.quietUntilTs as number);
    return true;
  };
  const isSilencedAt = (minOfDay: number, triggerAtMs: number) => {
    if (isMutedByQuietModeAt(triggerAtMs)) return true;
    if (input.sanctuaryOverrideUntilMs > triggerAtMs) return false;
    if (sleepDurMin > 0 && sleepDurMin < 900) {
      const m = ((minOfDay % 1440) + 1440) % 1440;
      if ((m - input.dailyRhythmPlan.bedtimeMin + 1440) % 1440 < sleepDurMin) return true;
    }
    return false;
  };

  if (input.includePrayerAnchors) {
    for (const p of input.prayers) {
      if (!p.isObligatory) continue;
      const triggerAtMs = msForMinuteToday(p.alarmMinutes);
      if (triggerAtMs > nowMs + 1_000 && (!isMutedByQuietModeAt(triggerAtMs) || input.adhanOverrideSilent)) {
        alarms.push({
          id: `prayer_${input.todayCairoIso}_${p.id}`,
          kind: 'prayer',
          title: `${p.emojiPair} ${p.nameAr}`,
          body:
            input.lifeProfile.adhanLeadMinutes > 0
              ? `متبقي ${input.lifeProfile.adhanLeadMinutes} د على أذان ${p.nameAr} (${formatMinutes12h(p.adhanMinutes, 'ar')})`
              : `حان الآن موعد أذان ${p.nameAr} (${formatMinutes12h(p.adhanMinutes, 'ar')})`,
          triggerAtMs,
          snoozeMinutes,
        });
      }
      const hasActiveEveningSunlight =
        input.sunlightSettings.enabled && input.sunlightSessions.some((s) => s.id === 'evening' && s.enabled);
      if (p.id === 'maghrib' && !hasActiveEveningSunlight && !input.lowEnergyActive) {
        // Evening sunlight window start — Maghrib − 30, same as sunlightEngine.ts (old redSunMinutes collided with Maghrib).
        const redSunMin = p.adhanMinutes - 30;
        const rsTriggerAtMs = msForMinuteToday(redSunMin);
        if (rsTriggerAtMs > nowMs + 1_000 && !isMutedByQuietModeAt(rsTriggerAtMs)) {
          alarms.push({
            id: `solar_redsun_${input.todayCairoIso}`,
            kind: 'prayer',
            title: '🌇 ☀️ الشمس الحمراء',
            body: `نافذة شمس المساء — الغروب بعد ~30 دقيقة (${formatMinutes12h(redSunMin, 'ar')})`,
            triggerAtMs: rsTriggerAtMs,
            snoozeMinutes,
          });
        }
        const magTrigger = msForMinuteToday(p.adhanMinutes);
        if (magTrigger > nowMs + 1_000 && !isMutedByQuietModeAt(magTrigger)) {
          alarms.push({
            id: `solar_maghrib_${input.todayCairoIso}`,
            kind: 'prayer',
            title: '🌆 غروب الشمس',
            body: `وقت الغروب والمغرب (${formatMinutes12h(p.adhanMinutes, 'ar')})`,
            triggerAtMs: magTrigger,
            snoozeMinutes,
          });
        }
      }
    }
  }

  const deferWaterAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('water') ?? false);
  if (input.waterRemindersEnabled && input.hydrationToday && !deferWaterAlarm) {
    const totalCups = input.dailyRhythmPlan.hydrationSlots.length || input.targetCups;
    input.dailyRhythmPlan.hydrationSlots.forEach((slot, idx) => {
      if (input.hydrationToday?.slots[idx]) return;
      if (input.lowEnergyActive && idx % 2 === 1) return;
      const triggerAtMs = msForMinuteToday(slot.timeMinutes);
      if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(slot.timeMinutes, triggerAtMs)) {
        alarms.push({
          id: `water_${input.todayCairoIso}_${slot.cupIndex}`,
          kind: 'water',
          title: `💧 كوب ماء #${slot.cupIndex} من ${totalCups}`,
          body: `موعد شرب ${input.dailyRhythmPlan.cupSizeMl} مل (${formatMinutes12h(slot.timeMinutes, 'ar')})\nالهدف اليومي: ${input.hydrationToday?.cupsLogged ?? 0}/${totalCups} كوب منجز حتى الآن`,
          triggerAtMs,
          snoozeMinutes,
        });
      }
    });
  }

  const alarmFajrMin = input.prayers.find((p) => p.id === 'fajr')?.adhanMinutes ?? 4 * 60 + 45;
  const alarmMaghribMin = input.prayers.find((p) => p.id === 'maghrib')?.adhanMinutes ?? 17 * 60 + 30;
  alarms.push(
    ...buildMedicationAlarmEntries({
      medications: input.medications,
      todayIso: input.todayCairoIso,
      todayWeekday: todayW,
      isFastingToday: Boolean(input.dailyRhythmPlan.isFastingToday),
      fajrMin: alarmFajrMin,
      maghribMin: alarmMaghribMin,
      nowMs,
      snoozeMinutes,
      deferredMedIds: input.travelState.active ? input.travelState.deferredMedIds ?? [] : null,
      msForMinuteToday,
      isSilencedAt,
    })
  );

  const sunlightDeferred = input.travelState.active && (input.travelState.deferredCategories?.includes('sunlight') ?? false);
  const fusions = resolveSunHabitFusions({
    habits: input.habits ?? [],
    todayIso: input.todayCairoIso,
    todayWeekday: todayW,
    isFastingToday: Boolean(input.dailyRhythmPlan.isFastingToday),
    prayers: input.prayers,
    plan: input.dailyRhythmPlan,
    profile: input.lifeProfile,
    sunEnabled: input.sunlightSettings.enabled,
    sunSessions: input.sunlightSessions,
    lowEnergyActive: input.lowEnergyActive,
    sunlightDeferredByTravel: sunlightDeferred,
  });
  const fusionByHabit = new Map(fusions.map((f) => [f.habitId, f] as const));
  const fusedSessionIds = new Set(fusions.map((f) => f.sessionId));

  const deferCalendarAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('calendar') ?? false);
  for (const block of input.liveBlocks) {
    if (
      block.deleted || block.completed || block.isAllDay || block.source === 'prayer' ||
      block.reflowStatus === 'postponed_travel' ||
      (deferCalendarAlarm && block.source === 'google_calendar') ||
      (input.lowEnergyActive && !block.isAnchor && block.source !== 'google_calendar') ||
      // The fused habit alarm already fires at this sun session's start.
      (block.id.startsWith('sunlight_') && fusedSessionIds.has(block.id.slice('sunlight_'.length) as SunlightSessionId))
    ) continue;
    const triggerAtMs = msForMinuteToday(block.startMin);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(block.startMin, triggerAtMs)) {
      const emoji = (block.emojiPair || '📅').trim();
      const titleText = cleanCalendarText(block.categoryAr) || 'موعد في التقويم';
      const desc = cleanCalendarText(block.description || '').slice(0, 220);
      const durMin = Math.max(5, block.durationMin || 30);
      alarms.push({
        id: `event_${input.todayCairoIso}_${block.id}_${block.startMin}`,
        kind: 'event',
        title: `${emoji} ${titleText}`,
        body: `${desc ? `${desc}\n` : ''}📅 تقويم Google · ${formatMinutes12h(block.startMin, 'ar')} (المدة ${durMin} د)`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }

  const deferTasksAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('tasks') ?? false);
  if (!deferTasksAlarm && !input.lowEnergyActive) {
    for (const tk of input.googleTasks) {
      if (tk.status === 'completed') continue;
      const info = extractTaskTimeMinutesForToday(tk, input.todayCairoIso, input.activeTimeZone);
      if (!info || !info.hasExplicitTime) continue;
      const triggerAtMs = msForMinuteToday(info.startMin);
      if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(info.startMin, triggerAtMs)) {
        const titleText = cleanCalendarText(tk.title) || 'مهمة مطلوبة الآن';
        const notes = cleanCalendarText(tk.notes || '').slice(0, 220);
        alarms.push({
          id: `task_${input.todayCairoIso}_${tk.id}_${info.startMin}`,
          kind: 'task',
          title: `☑️ ${titleText}`,
          body: `${notes ? `${notes}\n` : ''}مهام Google · ${formatMinutes12h(info.startMin, 'ar')}`,
          triggerAtMs,
          snoozeMinutes,
        });
      }
    }
    // Timed DayTasks (مهامي): open + future only. No Google taskId: native "تم" must never hit the Google Tasks API.
    for (const dt of input.dayTasks ?? []) {
      if (dt.completed) continue;
      const triggerAtMs = msForMinuteToday(dt.startMin);
      if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(dt.startMin, triggerAtMs)) {
        const emoji = dt.emoji || '☑️';
        alarms.push({
          id: `daytask_${input.todayCairoIso}_${dt.id}_${dt.startMin}`,
          kind: 'task',
          title: `${emoji} ${cleanCalendarText(dt.title) || 'مهمة مطلوبة الآن'}`,
          body: `مهامي · ${formatMinutes12h(dt.startMin, 'ar')}`,
          triggerAtMs,
          snoozeMinutes,
          soundFamily: resolveSoundFamily({ emoji }),
        });
      }
    }
  }

  if (!input.lowEnergyActive) {
    for (const habit of input.habits ?? []) {
      if (habit.status !== 'active' || habit.completedDates.includes(input.todayCairoIso)) continue;
      if (habit.skipOnFasting && input.dailyRhythmPlan.isFastingToday) continue;
      if (!isHabitCadenceDue(habit, input.todayCairoIso, todayW)) continue;
      const startMin =
        resolveHabitAlarmMin(habit, input.todayCairoIso, input.prayers, input.dailyRhythmPlan, input.lifeProfile, input.sunlightSessions) ??
        resolveHabitFallbackStartMin(input.resolvedHabits, habit.id);
      if (startMin === null) continue;
      const triggerAtMs = msForMinuteToday(startMin);
      if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(startMin, triggerAtMs)) {
        const { emoji: habitEmoji, cleanTitle: habitTitle } = splitLeadingEmoji(habit.title);
        const fusion = fusionByHabit.get(habit.id);
        if (fusion) {
          // ONE fused alarm replaces the habit alarm + the sun "start" alarm. 'event' kind = the sun sessions' native sound.
          alarms.push({
            id: `habit_${input.todayCairoIso}_${habit.id}_${startMin}`,
            kind: 'event',
            title: `${habitEmoji} ${habitTitle || habit.title} · ${fusion.sessionLabelAr}`,
            body: fusion.fusedDescriptionAr,
            triggerAtMs,
            snoozeMinutes,
            ...toFusionPayload(fusion),
          });
          continue;
        }
        alarms.push({
          id: `habit_${input.todayCairoIso}_${habit.id}_${startMin}`,
          kind: 'habit',
          title: `${habitEmoji} ${habitTitle || habit.title}`,
          body: `حان وقت عادتك · ${formatMinutes12h(startMin, 'ar')} (${habit.durationMin} د)`,
          triggerAtMs,
          snoozeMinutes,
        });
      }
    }
  }

  const deferSunlightAlarm = sunlightDeferred;
  if (input.sunlightSettings.enabled && !deferSunlightAlarm && !input.lowEnergyActive) {
    for (const session of input.sunlightSessions) {
      if (!session.enabled || session.isCloudBlocked) continue;
      const startTriggerAtMs = msForMinuteToday(session.alertMinutes);
      // Fused session: its "start" alert is replaced by the fused habit alarm (lead/end stay untouched).
      const startFused = fusedSessionIds.has(session.id) && session.leadMinutes <= 0;
      if (!startFused && startTriggerAtMs > nowMs + 1_000 && !isSilencedAt(session.alertMinutes, startTriggerAtMs)) {
        alarms.push({
          id: `sunlight_start_${input.todayCairoIso}_${session.id}`,
          kind: 'event',
          title: session.leadMinutes > 0 ? `${session.emoji} ${session.labelAr} بعد ${session.leadMinutes} د` : `${session.emoji} ابدأ ${session.labelAr} الآن`,
          body: `${session.descAr} · ${formatMinutes12h(session.startMinutes, 'ar')} (${session.durationMinutes} د)`,
          triggerAtMs: startTriggerAtMs,
          snoozeMinutes,
        });
      }
      const endTriggerAtMs = msForMinuteToday(session.endMinutes);
      if (endTriggerAtMs > nowMs + 1_000 && !isSilencedAt(session.endMinutes, endTriggerAtMs)) {
        alarms.push({
          id: `sunlight_end_${input.todayCairoIso}_${session.id}`,
          kind: 'event',
          title: `${session.emoji} انتهت جلسة ${session.labelAr}`,
          body: `اكتملت مدة التعرّض للشمس (${formatMinutes12h(session.endMinutes, 'ar')})`,
          triggerAtMs: endTriggerAtMs,
          snoozeMinutes,
        });
      }
    }
  }

  if (input.lifeProfile.enableWakeAlarm !== false) {
    const wakeMin = input.dailyRhythmPlan.dayStartMin;
    const suhoorMin = input.dailyRhythmPlan.isFastingToday ? wakeMin : null;
    const todayWakeMs = msForMinuteToday(wakeMin);
    // Today's wake time already passed → always keep tomorrow's wake alarm queued on Android.
    const wakePassed = todayWakeMs <= nowMs + 1_000;
    const wakeTriggerAtMs = wakePassed ? msForMinuteToday(wakeMin + 1440) : todayWakeMs;
    const wakeIso = wakePassed ? addDaysIso(input.todayCairoIso, 1) : input.todayCairoIso;
    if (wakeTriggerAtMs > nowMs + 1_000 && !isMutedByQuietModeAt(wakeTriggerAtMs)) {
      const isCombinedSuhoor = suhoorMin !== null && suhoorMin === wakeMin;
      alarms.push({
        id: `wake_${wakeIso}`,
        kind: 'event',
        title: isCombinedSuhoor ? '⏰ منبه الاستيقاظ والسحور' : '⏰ منبه الاستيقاظ',
        body: isCombinedSuhoor
          ? `حان وقت الاستيقاظ والسحور قبل الفجر (${formatMinutes12h(wakeMin, 'ar')})`
          : `حان وقت الاستيقاظ لبداية يومك (${formatMinutes12h(wakeMin, 'ar')})`,
        triggerAtMs: wakeTriggerAtMs,
        snoozeMinutes,
      });
    }
    if (suhoorMin !== null && suhoorMin !== wakeMin) {
      const suhoorTriggerAtMs = msForMinuteToday(suhoorMin);
      if (suhoorTriggerAtMs > nowMs + 1_000 && !isMutedByQuietModeAt(suhoorTriggerAtMs)) {
        alarms.push({
          id: `suhoor_${input.todayCairoIso}`,
          kind: 'event',
          title: '🌙 منبه السحور',
          body: `حان وقت الاستيقاظ للسحور (${formatMinutes12h(suhoorMin, 'ar')})`,
          triggerAtMs: suhoorTriggerAtMs,
          snoozeMinutes,
        });
      }
    }
  }

  alarms.sort((a, b) => a.triggerAtMs - b.triggerAtMs);
  return alarms.slice(0, 60).map((alarm) => ({
    ...alarm,
    soundFamily: resolveAlarmFamily(alarm),
    title: sanitizeEmojis(alarm.title, 2),
    body: sanitizeEmojis(alarm.body, 2),
  }));
}
