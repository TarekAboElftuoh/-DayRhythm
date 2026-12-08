import { formatMinutes12h } from '../../engines/prayerEngine';
import { slotLengthMin } from '../../engines/rhythm/magnetRange';
import { isSkippedOnFasting, resolvePinnedSlots } from '../../engines/rhythm/habitPriority';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../../engines/rhythm/habitSchedule';
import { isFastingWakeDuplicate } from '../../engines/rhythm/dawnGuard';
import { cleanCalendarText } from '../../services/api/blockDisplay';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { extractTaskTimeMinutesForToday } from '../../utils/appHelpers/misc';
import { buildOccurrenceKey, isOccurrenceDismissed } from '../alarmOccurrenceGuard';
import { hasMagnetRung, magnetOccurrenceKey, noteMagnetAlarm } from '../magnetRingLedger';
import { resolveHabitFallbackStartMin } from '../habitUpcoming';
import { resolveHabitSoundFamily, resolveSoundFamily } from '../../engines/audio/soundRegistry';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

/** Builds live schedule block, Google Task, and timed DayTask alarms. */
export function buildCalendarAndTaskAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx): ExactAlarmEntry[] {
  const alarms: ExactAlarmEntry[] = [];
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  const deferCalendarAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('calendar') ?? false);
  for (const block of input.liveBlocks) {
    if (
      // buildSunlightAlarms owns sun session alerts.
      block.id.startsWith('sunlight_') ||
      block.deleted || block.completed || block.isAllDay || block.source === 'prayer' ||
      block.reflowStatus === 'postponed_travel' ||
      isFastingWakeDuplicate(block, input.dailyRhythmPlan) ||
      (deferCalendarAlarm && block.source === 'google_calendar') ||
      (input.lowEnergyActive && !block.isAnchor && block.source !== 'google_calendar')
    ) continue;
    const triggerAtMs = msForMinuteToday(block.startMin);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(block.startMin, triggerAtMs)) {
      const emoji = (block.emojiPair || '📅').trim();
      const titleText = cleanCalendarText(block.categoryAr) || 'موعد في التقويم';
      const desc = cleanCalendarText(block.description || '').slice(0, 220);
      const durMin = Math.max(5, block.durationMin || 30);
      alarms.push({
        id: `event_${input.todayCairoIso}_${block.id}_${block.startMin}`,
        occurrenceKey: buildOccurrenceKey(block.id, input.todayCairoIso, block.startMin),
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

/** Builds due habit alarms. */
export function buildHabitAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx) {
  const alarms: ExactAlarmEntry[] = [];
  const slots: Record<string, string> = {};
  if (input.lowEnergyActive) return { alarms, slots };
  const { nowMs, todayW, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  const pinned = resolvePinnedSlots({
    habits: input.habits ?? [], todayIso: input.todayCairoIso, weekday: todayW, prayers: input.prayers,
    plan: input.dailyRhythmPlan, profile: input.lifeProfile, sunSessions: input.sunlightSessions,
  });

  for (const habit of input.habits ?? []) {
    // A blocked or unplaced habit has no slot anywhere, so it must not ring from any fallback.
    if (pinned.get(habit.id)?.blocked) continue;
    const listed = input.resolvedHabits?.find((r) => r.habit.id === habit.id);
    if (listed?.dueToday && !listed.slot) continue;
    if (habit.status !== 'active' || habit.completedDates.includes(input.todayCairoIso)) continue;
    if (isSkippedOnFasting(habit, input.dailyRhythmPlan)) continue;
    if (!isHabitCadenceDue(habit, input.todayCairoIso, todayW)) continue;
    // The list slot first: two habits of one period must not ring on the same minute.
    const startMin =
      resolveHabitFallbackStartMin(input.resolvedHabits, habit.id) ??
      resolveHabitAlarmMin(habit, input.todayCairoIso, input.prayers, input.dailyRhythmPlan, input.lifeProfile, input.sunlightSessions, pinned);
    if (startMin === null) continue;
    const slotKey = `habit_${input.todayCairoIso}_${habit.id}`;
    const alarmId = `${slotKey}_${startMin}`;
    slots[slotKey] = alarmId;
    const triggerAtMs = msForMinuteToday(startMin);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(startMin, triggerAtMs)) {
      const isMagnet = pinned.get(habit.id)?.tier === 'linked';
      const occurrenceKey = isMagnet
        ? magnetOccurrenceKey(habit.id, input.todayCairoIso)
        : buildOccurrenceKey(`habit_${habit.id}`, input.todayCairoIso, startMin);
      if (isMagnet) {
        const nowMin = startMin - (triggerAtMs - nowMs) / 60_000;
        if (isOccurrenceDismissed(occurrenceKey) || hasMagnetRung(habit.id, input.todayCairoIso, startMin, nowMin)) continue;
        noteMagnetAlarm(habit.id, input.todayCairoIso, startMin);
      }
      const { emoji: habitEmoji, cleanTitle: habitTitle } = splitLeadingEmoji(habit.title);
      alarms.push({
        id: alarmId,
        occurrenceKey,
        habitId: habit.id,
        soundFamily: resolveHabitSoundFamily(habitEmoji, habit.title),
        kind: 'habit',
        title: `${habitEmoji} ${habitTitle || habit.title}`,
        body: `حان وقت عادتك · ${formatMinutes12h(startMin, 'ar')}${habit.reminderOnly ? '' : ` (${slotLengthMin(pinned.get(habit.id), habit.durationMin)} د)`}`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }
  return { alarms, slots };
}
