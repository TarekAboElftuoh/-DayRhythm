import { habitAlarmOccurrences } from '../habitAlarmOccurrences';
import { classifyTaskSound } from '../../engines/audioEngine';
import { slotLengthMin } from '../../engines/rhythm/magnetRange';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { isFastingWakeDuplicate } from '../../engines/rhythm/dawnGuard';
import { cleanCalendarText } from '../../services/api/blockDisplay';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { calendarAlertText } from '../calendarAlertText';
import { buildOccurrenceKey, isOccurrenceDismissed } from '../alarmOccurrenceGuard';
import { hasMagnetRung, noteMagnetAlarm } from '../magnetRingLedger';
import { isAcknowledged } from '../../utils/acknowledgedBlocks';
import type { ReminderCheckCtx, UseRemindersEffectParams } from './types';

/** Checks live timeline blocks (calendar events & scheduled blocks). */
export function checkLiveBlockReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferCalendar = p.travelState.active && (p.travelState.deferredCategories?.includes('calendar') ?? false);
  p.liveBlocks.forEach((block) => {
    if (
      block.deleted || block.completed || (block.isAllDay && !block.ringsAtStart) || block.source === 'prayer' ||
      block.reflowStatus === 'postponed_travel' ||
      isFastingWakeDuplicate(block, p.dailyRhythmPlan) ||
      // useSunlightEffects owns sun alerts; checkHabitReminders owns habit alerts.
      block.id.startsWith('sunlight_') ||
      block.id.startsWith('habit_') ||
      (deferCalendar && block.source === 'google_calendar') ||
      (p.lowEnergyActive && !block.isAnchor && block.source !== 'google_calendar') ||
      isAcknowledged(p.acknowledgedBlockIdsRef.current, block.id, block.startMin)
    ) return;
    const occurrenceKey = buildOccurrenceKey(block.id, ctx.todayIso, block.startMin);
    const key = `${ctx.todayIso}:event:${block.id}:${block.startMin}`;
    if (p.firedReminderKeysRef.current.has(key)) return;
    if (!ctx.canFireScheduled(occurrenceKey, block.startMin, 2)) return;
    const { emoji, title, description } = calendarAlertText(block);
    const soundCat = classifyTaskSound(block.categoryAr, block.emojiPair, block.isAnchor);
    const fired = p.triggerTaskAlert(emoji, soundCat, {
      privacyEmoji: emoji, displayTitle: title, sourceLabel: 'تقويم Google',
      description, blockId: block.id, occurrenceKey,
    });
    if (fired !== false) p.firedReminderKeysRef.current.add(key);
  });
}

/** Checks timed DayTasks due at the current minute. */
export function checkTaskReminders(p: UseRemindersEffectParams, ctx: ReminderCheckCtx): void {
  const deferTasks = p.travelState.active && (p.travelState.deferredCategories?.includes('tasks') ?? false);
  if (deferTasks || p.lowEnergyActive) return;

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

  const occurrences = habitAlarmOccurrences({
    habits: p.habits ?? [], todayIso: ctx.todayIso, weekday: ctx.todayW, prayers: p.prayers,
    plan: p.dailyRhythmPlan, profile: p.lifeProfile, sunSessions: p.sunlightSessions,
    travelState: p.travelState, resolved: p.resolvedHabits,
  });
  const seenHabitKeys = new Set<string>();
  for (const { habit, slot, startMin, ledgerId, occurrenceIso, occurrenceKey: occurrenceKeyHabit } of occurrences) {
    if (occurrenceIso !== ctx.todayIso || isOccurrenceDismissed(occurrenceKeyHabit)) continue;
    const isMagnet = slot?.tier === 'linked';
    if (isMagnet && hasMagnetRung(ledgerId, occurrenceIso, startMin, p.nowTickMin)) continue;
    const keyHabit = `${occurrenceIso}:habit:${ledgerId}:${startMin}`;
    if (seenHabitKeys.has(occurrenceKeyHabit) || seenHabitKeys.has(keyHabit)) continue;
    seenHabitKeys.add(occurrenceKeyHabit);
    seenHabitKeys.add(keyHabit);
    if (p.firedReminderKeysRef.current.has(keyHabit)) continue;
    if (!ctx.canFireScheduled(occurrenceKeyHabit, startMin, 2)) continue;
    const { emoji: habitEmoji, cleanTitle: habitTitle } = splitLeadingEmoji(habit.title);
    const firedHabit = p.triggerTaskAlert(habitEmoji, 'walk_health', {
      privacyEmoji: habitEmoji,
      displayTitle: habitTitle || habit.title,
      sourceLabel: 'عادات اليوم',
      description: `حان وقت عادتك (${formatMinutes12h(startMin, 'ar')})${habit.reminderOnly ? '' : ` · ${slotLengthMin(slot, habit.durationMin)} د`}`,
      blockId: `habit_${habit.id}`,
      habitId: habit.id,
      occurrenceKey: occurrenceKeyHabit,
    });
    if (firedHabit !== false) {
      p.firedReminderKeysRef.current.add(keyHabit);
      if (isMagnet) noteMagnetAlarm(ledgerId, occurrenceIso, startMin);
    }
  }
}
