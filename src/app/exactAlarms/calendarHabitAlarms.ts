import { habitAlarmOccurrences } from '../habitAlarmOccurrences';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { slotLengthMin } from '../../engines/rhythm/magnetRange';
import { isFastingWakeDuplicate } from '../../engines/rhythm/dawnGuard';
import { cleanCalendarText } from '../../services/api/blockDisplay';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { calendarAlertText } from '../calendarAlertText';
import { buildOccurrenceKey, isOccurrenceDismissed } from '../alarmOccurrenceGuard';
import { hasMagnetRung, noteMagnetAlarm } from '../magnetRingLedger';
import { resolveHabitSoundFamily, resolveSoundFamily } from '../../engines/audio/soundRegistry';
import type { AlarmBuildCtx, BuildExactAlarmsInput, ExactAlarmEntry } from './types';

/** Builds live schedule block and timed DayTask alarms. */
export type ItemSlots = Partial<Record<`event_${string}` | `daytask_${string}`, string>>;

export function buildCalendarAndTaskAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx) {
  const alarms: ExactAlarmEntry[] = [];
  const itemSlots: ItemSlots = {};
  const { nowMs, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  const deferCalendarAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('calendar') ?? false);
  for (const block of input.liveBlocks) {
    if (
      // buildSunlightAlarms owns sun session alerts; buildHabitAlarms owns habit alerts.
      block.id.startsWith('sunlight_') ||
      block.id.startsWith('habit_') ||
      block.deleted || block.completed || (block.isAllDay && !block.ringsAtStart) || block.source === 'prayer' ||
      block.reflowStatus === 'postponed_travel' ||
      isFastingWakeDuplicate(block, input.dailyRhythmPlan) ||
      (deferCalendarAlarm && block.source === 'google_calendar') ||
      (input.lowEnergyActive && !block.isAnchor && block.source !== 'google_calendar')
    ) continue;
    const id = `event_${input.todayCairoIso}_${block.id}_${block.startMin}`;
    itemSlots[`event_${block.id}`] = id;
    const triggerAtMs = msForMinuteToday(block.startMin);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(block.startMin, triggerAtMs)) {
      const { emoji, title, description: desc } = calendarAlertText(block);
      const durMin = Math.max(5, block.durationMin || 30);
      const length = block.ringsAtStart ? 'أكثر من يوم' : `المدة ${durMin} د`;
      alarms.push({
        id,
        occurrenceKey: buildOccurrenceKey(block.id, input.todayCairoIso, block.startMin),
        kind: 'event',
        title: `${emoji} ${title}`,
        body: `${desc ? `${desc}\n` : ''}📅 تقويم Google · ${formatMinutes12h(block.startMin, 'ar')} (${length})`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }

  const deferTasksAlarm = input.travelState.active && (input.travelState.deferredCategories?.includes('tasks') ?? false);
  if (!deferTasksAlarm && !input.lowEnergyActive) {
    // Timed DayTasks (مهامي): open + future only. No Google taskId: native "تم" must never hit the Google Tasks API.
    for (const dt of input.dayTasks ?? []) {
      if (dt.completed) continue;
      const id = `daytask_${input.todayCairoIso}_${dt.id}_${dt.startMin}`;
      itemSlots[`daytask_${dt.id}`] = id;
      const triggerAtMs = msForMinuteToday(dt.startMin);
      if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(dt.startMin, triggerAtMs)) {
        const emoji = dt.emoji || '☑️';
        alarms.push({
          id,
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
  return { alarms, itemSlots };
}

/** Builds due habit alarms. `ahead`: a later day is being queued, so today's ring records stay as they are. */
export function buildHabitAlarms(input: BuildExactAlarmsInput, ctx: AlarmBuildCtx, ahead = false) {
  const alarms: ExactAlarmEntry[] = [];
  const slots: Record<string, string> = {};
  if (input.lowEnergyActive) return { alarms, slots };
  const { nowMs, todayW, snoozeMinutes, msForMinuteToday, isSilencedAt } = ctx;

  const occurrences = habitAlarmOccurrences({
    habits: input.habits ?? [], todayIso: input.todayCairoIso, weekday: todayW, prayers: input.prayers,
    plan: input.dailyRhythmPlan, profile: input.lifeProfile, sunSessions: input.sunlightSessions,
    travelState: input.travelState, resolved: input.resolvedHabits, ahead,
  });
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const seenHabitStarts = new Set<string>();
  for (const { habit, slot, startMin, ledgerId, occurrenceIso, occurrenceKey, fromToday } of occurrences) {
    if (isOccurrenceDismissed(occurrenceKey)) continue;
    const slotKey = `habit_${occurrenceIso}_${ledgerId}`;
    const alarmId = `${slotKey}_${startMin}`;
    slots[slotKey] = alarmId;
    const triggerAtMs = msForMinuteToday(fromToday);
    if (triggerAtMs > nowMs + 1_000 && !isSilencedAt(fromToday, triggerAtMs)) {
      const isMagnet = slot?.tier === 'linked';
      const habitStartKey = `${habit.id}:${occurrenceIso}:${startMin}`;
      if (seenIds.has(alarmId) || seenKeys.has(occurrenceKey) || seenHabitStarts.has(habitStartKey)) continue;
      if (isMagnet) {
        const nowMin = startMin - (triggerAtMs - nowMs) / 60_000;
        if (hasMagnetRung(ledgerId, occurrenceIso, startMin, nowMin)) continue;
        if (!ahead && occurrenceIso === input.todayCairoIso) noteMagnetAlarm(ledgerId, occurrenceIso, startMin);
      }
      seenIds.add(alarmId);
      seenKeys.add(occurrenceKey);
      seenHabitStarts.add(habitStartKey);
      const { emoji: habitEmoji, cleanTitle: habitTitle } = splitLeadingEmoji(habit.title);
      alarms.push({
        id: alarmId,
        occurrenceKey,
        habitId: habit.id,
        soundFamily: resolveHabitSoundFamily(habitEmoji, habit.title),
        kind: 'habit',
        title: `${habitEmoji} ${habitTitle || habit.title}`,
        body: `حان وقت عادتك · ${formatMinutes12h(startMin, 'ar')}${habit.reminderOnly ? '' : ` (${slotLengthMin(slot, habit.durationMin)} د)`}`,
        triggerAtMs,
        snoozeMinutes,
      });
    }
  }
  return { alarms, slots };
}
