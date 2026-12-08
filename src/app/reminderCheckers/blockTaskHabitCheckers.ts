import { classifyTaskSound } from '../../engines/audioEngine';
import { slotLengthMin } from '../../engines/rhythm/magnetRange';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { isSkippedOnFasting, resolvePinnedSlots } from '../../engines/rhythm/habitPriority';
import { isHabitCadenceDue, resolveHabitAlarmMin } from '../../engines/rhythm/habitSchedule';
import { isFastingWakeDuplicate } from '../../engines/rhythm/dawnGuard';
import { cleanCalendarText } from '../../services/api/blockDisplay';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { extractTaskTimeMinutesForToday } from '../../utils/appHelpers/misc';
import { buildOccurrenceKey } from '../alarmOccurrenceGuard';
import { resolveHabitFallbackStartMin } from '../habitUpcoming';
import { hasMagnetRung, magnetOccurrenceKey, noteMagnetAlarm } from '../magnetRingLedger';
import { filterTravelPausedHabits } from '../../engines/schedule/travelPause';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

/** Checks live timeline blocks (calendar events & scheduled blocks). */
export function checkLiveBlockReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferCalendar = p.travelState.active && (p.travelState.deferredCategories?.includes('calendar') ?? false);
  p.liveBlocks.forEach((block) => {
    if (
      block.deleted || block.completed || block.isAllDay || block.source === 'prayer' ||
      block.reflowStatus === 'postponed_travel' ||
      isFastingWakeDuplicate(block, p.dailyRhythmPlan) ||
      // useSunlightEffects owns sun session alerts; the block card would ring a second (prayer) clip.
      block.id.startsWith('sunlight_') ||
      (deferCalendar && block.source === 'google_calendar') ||
      (p.lowEnergyActive && !block.isAnchor && block.source !== 'google_calendar') ||
      p.acknowledgedBlockIdsRef.current.has(block.id)
    ) return;
    const occurrenceKey = buildOccurrenceKey(block.id, ctx.todayIso, block.startMin);
    const key = `${ctx.todayIso}:event:${block.id}:${block.startMin}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, block.startMin, 2)) return;
    const emojiOnly = (block.emojiPair || '📅').trim();
    const cleanTitle = cleanCalendarText(block.categoryAr) || 'موعد في التقويم';
    const soundCat = classifyTaskSound(block.categoryAr, block.emojiPair, block.isAnchor);
    const fired = p.triggerTaskAlert(emojiOnly, soundCat, {
      privacyEmoji: emojiOnly, displayTitle: cleanTitle, sourceLabel: 'تقويم Google',
      description: block.description, blockId: block.id, occurrenceKey,
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });
}

/** Checks Google Tasks and timed DayTasks due at the current minute. */
export function checkTaskReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferTasks = p.travelState.active && (p.travelState.deferredCategories?.includes('tasks') ?? false);
  if (deferTasks || p.lowEnergyActive) return;

  p.googleTasks.forEach((tk) => {
    if (tk.status === 'completed') return;
    const info = extractTaskTimeMinutesForToday(tk, ctx.todayIso, p.activeTimeZone);
    if (!info || !info.hasExplicitTime) return;
    const occurrenceKey = buildOccurrenceKey(tk.id, ctx.todayIso, info.startMin);
    const key = `${ctx.todayIso}:gtask:${tk.id}:${info.startMin}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, info.startMin, 2)) return;
    const cleanTitle = cleanCalendarText(tk.title) || 'مهمة مطلوبة الآن';
    const soundCat = classifyTaskSound(tk.title, '☑️', false);
    const fired = p.triggerTaskAlert('☑️', soundCat, {
      privacyEmoji: '☑️', displayTitle: cleanTitle,
      sourceLabel: tk.taskListTitle ? `مهام · ${tk.taskListTitle}` : 'مهام Google',
      taskId: tk.id, taskListId: tk.taskListId, description: tk.notes, occurrenceKey,
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });

  // Timed DayTasks (مهامي): 'general' category so the emoji resolves to its organic foley family.
  (p.dayTasks ?? []).forEach((dt) => {
    if (dt.completed) return;
    const occurrenceKey = buildOccurrenceKey(`daytask_${dt.id}`, ctx.todayIso, dt.startMin);
    const key = `${ctx.todayIso}:daytask:${dt.id}:${dt.startMin}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, dt.startMin, 2)) return;
    const emoji = dt.emoji || '☑️';
    const fired = p.triggerTaskAlert(emoji, 'general', {
      privacyEmoji: emoji,
      displayTitle: cleanCalendarText(dt.title) || 'مهمة مطلوبة الآن',
      sourceLabel: 'مهامي',
      dayTaskId: dt.id,
      occurrenceKey,
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });
}

/** Checks due habit alerts. */
export function checkHabitReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  if (!p.habits || !p.lifeProfile || p.lowEnergyActive) return;

  const habits = filterTravelPausedHabits(p.habits, p.travelState, ctx.todayIso);
  const pinned = resolvePinnedSlots({
    habits, todayIso: ctx.todayIso, weekday: ctx.todayW, prayers: p.prayers,
    plan: p.dailyRhythmPlan, profile: p.lifeProfile, sunSessions: p.sunlightSessions,
  });

  for (const habit of habits) {
    // A blocked or unplaced habit stays silent.
    if (pinned.get(habit.id)?.blocked) continue;
    const listed = p.resolvedHabits?.find((r) => r.habit.id === habit.id);
    if (listed?.dueToday && !listed.slot) continue;
    if (habit.status !== 'active' || habit.completedDates.includes(ctx.todayIso)) continue;
    if (isSkippedOnFasting(habit, p.dailyRhythmPlan)) continue;
    if (!isHabitCadenceDue(habit, ctx.todayIso, ctx.todayW)) continue;
    // Same order as the native alarm builder, so phone and PC share one minute and occurrenceKey.
    const startMin =
      resolveHabitFallbackStartMin(p.resolvedHabits, habit.id) ??
      resolveHabitAlarmMin(habit, ctx.todayIso, p.prayers, p.dailyRhythmPlan, p.lifeProfile, p.sunlightSessions, pinned);
    if (startMin === null) continue;
    const isMagnet = pinned.get(habit.id)?.tier === 'linked';
    if (isMagnet && hasMagnetRung(habit.id, ctx.todayIso, startMin, p.nowTickMin)) continue;
    const occurrenceKeyHabit = isMagnet
      ? magnetOccurrenceKey(habit.id, ctx.todayIso)
      : buildOccurrenceKey(`habit_${habit.id}`, ctx.todayIso, startMin);
    const keyHabit = `${ctx.todayIso}:habit:${habit.id}:${startMin}`;
    if (p.firedReminderKeysRef.current.has(keyHabit)) continue;
    if (!ctx.canFireScheduled(occurrenceKeyHabit, startMin, 2)) continue;
    const { emoji: habitEmoji, cleanTitle: habitTitle } = splitLeadingEmoji(habit.title);
    const firedHabit = p.triggerTaskAlert(habitEmoji, 'walk_health', {
      privacyEmoji: habitEmoji,
      displayTitle: habitTitle || habit.title,
      sourceLabel: 'عادات اليوم',
      description: `حان وقت عادتك (${formatMinutes12h(startMin, 'ar')})${habit.reminderOnly ? '' : ` · ${slotLengthMin(pinned.get(habit.id), habit.durationMin)} د`}`,
      blockId: `habit_${habit.id}`,
      habitId: habit.id,
      occurrenceKey: occurrenceKeyHabit,
    });
    if (firedHabit !== false) {
      p.firedReminderKeysRef.current.add(keyHabit);
      if (isMagnet) noteMagnetAlarm(habit.id, ctx.todayIso, startMin);
    }
  }
}
