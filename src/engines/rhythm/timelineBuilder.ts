import { clampHabitDuration } from './habitLimits';
import { resolveWeekdayFromIso } from './habitAnchors';
import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, GoogleTaskItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import { filterOutLegacyMedicationEvents } from './medicationCalendarFilter';
import {
  calculateEgyptianPrayerTimes, formatMinutes12h, formatMinutes24h,
  formatTime24To12h, getSpecialFastDay, parseIsoToTimeZoneInfo,
} from '../prayerEngine';
import { computeFreeWindows } from './freeWindows';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from './timelineIntervals';
import { isFastingWakeDuplicate } from './dawnGuard';
import { habitHardIntervals } from './anchorMatrix';
import { buildSystemBackgroundBlocks } from './timelineSystemBlocks';
import { claimFreeInterval, findNearestFreeSlot, mapMinutesToHabitAnchor } from './timelineHelpers';
import { parseTaskDurationMin, parseTaskMinutesForTimeline } from './taskTimeParse';
import { placeTimelineHabits } from './timelineHabits';
import { flexibleAddedToday, trimWindowsBefore } from './habitAddedToday';
import { classifyScientificTaskEnergy, isSystemBlockId, type BuildDayTimelineInput, type DayTimelineModel, type DayTimelinePlacedItem, type DayTimelineUnplacedItem } from './timelineTypes';

const MIN_DURATION_MIN = 5;

export function buildDayTimelineModel(input: BuildDayTimelineInput): DayTimelineModel {
  const {
    prayers,
    plan,
    profile,
    habits = [],
    blocks = [],
    medications = [],
    googleTasks = [],
    calendarEvents = [],
    todayIso,
    timeZone,
  } = input;
  const weekday = input.weekday ?? resolveWeekdayFromIso(todayIso);
  const { lockedBlocks, collisionIntervals } = buildLockedIntervalsAndBlocks(prayers, plan, profile, weekday ?? undefined);
  lockedBlocks.push(...buildSystemBackgroundBlocks(prayers, plan, blocks, medications, weekday, lockedBlocks, { dateIso: todayIso, profile }));
  lockedBlocks.sort((a, b) => a.startMin - b.startMin);

  const bedtime = plan.bedtimeMin > plan.wakeMin ? plan.bedtimeMin : 1440;
  const windDownStartMin =
    plan.seasonalSleep?.windDownStartMin ?? Math.max(plan.wakeMin, bedtime - 55);

  const placedBlocks: DayTimelinePlacedItem[] = [];
  const unplacedBlocks: DayTimelineUnplacedItem[] = [];
  const validFixedBlocks: ScheduleBlock[] = [];
  const deepWorkRanges: Array<[number, number]> = [];

  // 1. Evaluate movable ScheduleBlocks (never force colliding items onto locked time)
  for (const blk of blocks) {
    if (blk.deleted || blk.isAllDay || blk.source === 'prayer' || blk.isAnchor) continue;
    if (isFastingWakeDuplicate(blk, plan)) continue;
    // System items are non-blocking: they never collide, never split free windows, never get unplaced.
    const isSystem = isSystemBlockId(blk.id);
    const dur = isSystem ? Math.max(0, Math.round(blk.durationMin ?? 30)) : Math.max(MIN_DURATION_MIN, Math.round(blk.durationMin || 30));
    // Completed items never go back to "تحتاج توظيف"; they stay in المنتهي.
    const collision = isSystem ? null : findLockedCollision(blk.startMin, blk.startMin + dur, collisionIntervals);
    if (collision && !blk.completed) {
      unplacedBlocks.push({
        id: `unplaced_blk_${blk.id}`,
        kind: 'event',
        sourceId: blk.id,
        title: blk.categoryAr,
        emoji: blk.emojiPair || '📅',
        durationMin: dur,
        requestedStartMin: blk.startMin,
        conflictKind: collision.kind,
        conflictReasonAr: collision.reasonAr,
        suggestedSlot: null,
        googleEventId: blk.googleEventId,
        googleCalendarId: blk.googleCalendarId,
        scheduleBlock: blk,
      });
      continue;
    }
    if (!isSystem) validFixedBlocks.push(blk);
    const energy = classifyScientificTaskEnergy(blk.categoryAr);
    if (energy === 'deep_focus') {
      deepWorkRanges.push([blk.startMin, blk.startMin + dur]);
    }
    placedBlocks.push({
      id: `placed_blk_${blk.id}`,
      kind: 'event',
      sourceId: blk.id,
      title: blk.categoryAr,
      emoji: blk.emojiPair || '📅',
      startMin: blk.startMin,
      endMin: blk.startMin + dur,
      durationMin: dur,
      completed: blk.completed,
      energyCategory: energy,
      subtitleAr: blk.calendarTitle,
      googleEventId: blk.googleEventId,
      googleCalendarId: blk.googleCalendarId,
      googleHtmlLink: blk.googleHtmlLink,
      scheduleBlockId: blk.id,
      scheduleBlock: blk,
    });
  }

  // 2. Compute clean freeWindows excluding locked blocks & valid fixed events
  const freeWindows = computeFreeWindows({
    prayers,
    plan,
    profile,
    occupiedBlocks: validFixedBlocks,
    calendarEvents: filterOutLegacyMedicationEvents(calendarEvents),
    todayIso,
    timeZone,
    // A shorter habit must still see the short gaps it fits in.
    minGapMinutes: habits.reduce((min, h) => (h.status === 'active' && !h.reminderOnly ? Math.min(min, clampHabitDuration(h.durationMin || 30)) : min), 15),
  });
  const remaining: FreeWindow[] = freeWindows.map((w) => ({ ...w }));

  // 3. Evaluate today's Google Tasks
  const placedTitlesNorm = new Set(
    placedBlocks.map((p) => `${p.title.trim().toLowerCase()}|${p.startMin}`)
  );
  for (const tk of googleTasks) {
    if (tk.status === 'completed' || tk.title === 'sync_state' || tk.taskListTitle === '[DayRhythm Sync Vault]') {
      continue;
    }
    const parsed = parseTaskMinutesForTimeline(tk, todayIso, timeZone ?? profile.currentTimeZone);
    if (!parsed) continue;
    const dur = parseTaskDurationMin(tk) ?? 30;
    if (!parsed.hasExplicitTime) {
      unplacedBlocks.push({
        id: `unplaced_task_${tk.id}`,
        kind: 'task',
        sourceId: tk.id,
        title: tk.title,
        emoji: '☑️',
        durationMin: dur,
        requestedStartMin: null,
        conflictKind: 'anchor_unavailable',
        conflictReasonAr: 'مهمة اليوم بدون وقت محدد',
        suggestedSlot: null,
        googleTaskId: tk.id,
        googleTaskListId: tk.taskListId,
        googleTask: tk,
      });
      continue;
    }
    if (placedTitlesNorm.has(`${tk.title.trim().toLowerCase()}|${parsed.startMin}`)) continue;
    const collision = findLockedCollision(parsed.startMin, parsed.startMin + dur, collisionIntervals);
    if (collision) {
      unplacedBlocks.push({
        id: `unplaced_task_${tk.id}`,
        kind: 'task',
        sourceId: tk.id,
        title: tk.title,
        emoji: '☑️',
        durationMin: dur,
        requestedStartMin: parsed.startMin,
        conflictKind: collision.kind,
        conflictReasonAr: collision.reasonAr,
        suggestedSlot: null,
        googleTaskId: tk.id,
        googleTaskListId: tk.taskListId,
        googleTask: tk,
      });
      continue;
    }

    // Reserve from remaining free windows if falling inside one
    for (let w = 0; w < remaining.length; w++) {
      if (parsed.startMin < remaining[w].endMin && parsed.startMin + dur > remaining[w].startMin) {
        const ovS = Math.max(remaining[w].startMin, parsed.startMin);
        const ovE = Math.min(remaining[w].endMin, parsed.startMin + dur);
        if (ovE > ovS) {
          claimFreeInterval(remaining, w, ovS, ovE - ovS, prayers, plan);
        }
        break;
      }
    }
    const energy = classifyScientificTaskEnergy(tk.title);
    if (energy === 'deep_focus') {
      deepWorkRanges.push([parsed.startMin, parsed.startMin + dur]);
    }
    placedBlocks.push({
      id: `placed_task_${tk.id}`,
      kind: 'task',
      sourceId: tk.id,
      title: tk.title,
      emoji: '☑️',
      startMin: parsed.startMin,
      endMin: parsed.startMin + dur,
      durationMin: dur,
      completed: false,
      energyCategory: energy,
      googleTaskId: tk.id,
      googleTaskListId: tk.taskListId,
      googleTask: tk,
    });
  }

  // 3b. Timed DayTasks: point-in-time unless resized. Advisory only: no collision check, no free-window claim.
  for (const dt of input.dayTasks ?? []) {
    placedBlocks.push({
      id: `placed_daytask_${dt.id}`,
      kind: 'task',
      sourceId: dt.id,
      title: dt.title,
      emoji: dt.emoji ?? '☑️',
      startMin: dt.startMin,
      endMin: dt.startMin + (dt.durationMin ?? 0),
      durationMin: dt.durationMin ?? 0,
      completed: dt.completed,
      energyCategory: 'light',
      dayTaskId: dt.id,
    });
  }

  const habitZone = timeZone ?? profile.currentTimeZone;
  const addedToday = flexibleAddedToday(habits, todayIso, habitZone);
  const placeHabits = (list: typeof habits) => placeTimelineHabits({
    habits: list,
    todayIso,
    weekday,
    prayers,
    profile,
    plan,
    collisionIntervals,
    remaining,
    deepWorkRanges,
    placedBlocks,
    unplacedBlocks,
    sunSessions: input.sunSessions,
  });
  placeHabits(habits.filter((h) => !addedToday.has(h)));
  // Flexible habits added today go last, from the time they were added (the Today list reads these results).
  for (const [habit, floorMin] of addedToday) {
    trimWindowsBefore(remaining, floorMin, prayers, plan);
    placeHabits([habit]);
  }

  // 5. Nearest valid slot per unplaced item: closest free position to the requested time (earlier
  //    or later), never before now, fitting the full duration. Null => auto-place is locked in the UI.
  const roundUpTo5 = (m: number) => Math.ceil(m / 5) * 5;
  const earliestMin = roundUpTo5(Math.max(input.nowMin ?? plan.dayStartMin, plan.dayStartMin));
  const suggestionPool: FreeWindow[] = remaining.map((w) => ({ ...w }));
  for (const item of unplacedBlocks) {
    const itemEnergy = classifyScientificTaskEnergy(item.title);
    item.suggestedSlot = findNearestFreeSlot({
      durationMin: item.habit?.reminderOnly ? 1 : item.durationMin,
      targetStartMin: item.requestedStartMin ?? earliestMin,
      earliestMin,
      latestEndMin:
        itemEnergy === 'deep_focus' ? windDownStartMin
          : itemEnergy === 'exercise' ? Math.max(plan.wakeMin, bedtime - 120)
          : undefined,
      remainingWindows: suggestionPool,
      prayers,
      plan,
      claim: !item.habit?.reminderOnly,
    });
  }

  placedBlocks.sort((a, b) => a.startMin - b.startMin);

  return {
    wakeMin: plan.dayStartMin,
    bedtimeMin: plan.bedtimeMin,
    windDownStartMin,
    lockedBlocks,
    placedBlocks,
    unplacedBlocks,
    freeWindows,
    hardIntervals: habitHardIntervals(prayers, plan, profile, weekday ?? undefined),
  };
}

