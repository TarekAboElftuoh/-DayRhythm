import type { SunlightSessionId } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../../engines/rhythm/habitSchedule';
import { isFastingWakeDuplicate } from '../../engines/rhythm/dawnGuard';
import { toFusionPayload, type SunHabitFusion } from '../../engines/rhythm/sunHabitFusion';
import { cleanCalendarText } from '../../services/apiClient';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { extractTaskTimeMinutesForToday } from '../../utils/appHelpers';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { resolveHabitFallbackStartMin } from '../habitUpcoming';
import { resolveHabitSoundFamily, resolveSoundFamily, SUN_SESSION_FAMILY } from '../../engines/audio/soundRegistry';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

/** Builds live schedule block, Google Task, and timed DayTask alarms. */
export function buildCalendarAndTaskAlarms(
  input: BuildExactAlarmsInput,
  ctx: AlarmBuildCtx,
  fusedSessionIds: Set<SunlightSessionId>
): ExactAlarmEntry[] {
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  const deferCalendarAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('calendar') ?? false);
  for (const block of input.liveBlocks) {
    const sun = input.sunlightSessions.find((s) => `sunlight_${s.id}` === block.id);
    if (
      // Without a lead, the sunlight_start alarm already rings on this minute.
      (sun && sun.leadMinutes <= 0) ||
      block.deleted || block.completed || block.isAllDay || block.source === 'prayer' ||
      block.reflowStatus === 'postponed_travel' ||
      isFastingWakeDuplicate(block, input.dailyRhythmPlan) ||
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
        // With a lead, this block alarm is the phone's "start now" alert: same key and clip as the web.
        occurrenceKey: buildOccurrenceKey(sun ? `sunlight_start_${sun.id}` : block.id, input.todayCairoIso, block.startMin),
        soundFamily: sun ? SUN_SESSION_FAMILY[sun.id] : undefined,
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
          occurrenceKey: buildOccurrenceKey(tk.id, input.todayCairoIso, info.startMin),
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
          occurrenceKey: buildOccurrenceKey(`daytask_${dt.id}`, input.todayCairoIso, dt.startMin),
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
  return alarms;
}

/** Builds due habit alarms, fusing with sunlight start alarms where configured. */
export function buildHabitAlarms(
  input: BuildExactAlarmsInput,
  ctx: AlarmBuildCtx,
  fusionByHabit: Map<string, SunHabitFusion>
): ExactAlarmEntry[] {
  if (input.lowEnergyActive) return [];
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, todayW, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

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
      const occurrenceKey = buildOccurrenceKey(`habit_${habit.id}`, input.todayCairoIso, startMin);
      if (fusion) {
        // ONE fused alarm replaces the habit alarm + the sun "start" alarm. 'event' kind = the sun sessions' native sound.
        alarms.push({
          id: `habit_${input.todayCairoIso}_${habit.id}_${startMin}`,
          occurrenceKey,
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
        occurrenceKey,
        soundFamily: resolveHabitSoundFamily(habitEmoji, habit.title),
        kind: 'habit',
        title: `${habitEmoji} ${habitTitle || habit.title}`,
        body: `حان وقت عادتك · ${formatMinutes12h(startMin, 'ar')} (${habit.durationMin} د)`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }
  return alarms;
}
