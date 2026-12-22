import { visibleRecoveryRest } from './timelineMagnets';
import { clampHabitDuration } from './habitLimits';
import { resolveWeekdayFromIso } from './habitAnchors';
import type { FreeWindow, ScheduleBlock } from '../../types/dayrhythm';
import { filterOutLegacyMedicationEvents } from './medicationCalendarFilter';
import { computeFreeWindows } from './freeWindows';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from './timelineIntervals';
import { isFastingWakeDuplicate } from './dawnGuard';
import { habitHardIntervals } from './anchorMatrix';
import { buildSystemBackgroundBlocks } from './timelineSystemBlocks';
import { findNearestFreeSlot } from './timelineHelpers';
import { placeDayTasks, POINT_TASK_SPAN_MIN } from './dayTaskPlacement';
import { placeTimelineHabits } from './timelineHabits';
import { flexibleAddedToday, trimWindowsBefore } from './habitAddedToday';
import { classifyScientificTaskEnergy, isSystemBlockId, type BuildDayTimelineInput, type DayTimelineModel, type DayTimelinePlacedItem, type DayTimelineUnplacedItem } from './timelineTypes';

import { getEventOverlap } from './eventOverlapPrefs';

const MIN_DURATION_MIN = 5;

export function buildDayTimelineModel(input: BuildDayTimelineInput): DayTimelineModel {
  const {
    prayers,
    plan,
    profile,
    habits = [],
    blocks = [],
    medications = [],
    calendarEvents = [],
    todayIso,
    timeZone,
    nowMin,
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

  // 1. Evaluate movable ScheduleBlocks, retaining a running event that overlaps a prayer guard.
  for (const blk of blocks) {
    if (blk.deleted || blk.isAllDay || blk.source === 'prayer' || blk.isAnchor) continue;
    if (isFastingWakeDuplicate(blk, plan)) continue;
    // System items are non-blocking: they never collide, never split free windows, never get unplaced.
    const isSystem = isSystemBlockId(blk.id);
    const dur = isSystem ? Math.max(0, Math.round(blk.durationMin ?? 30)) : Math.max(MIN_DURATION_MIN, Math.round(blk.durationMin || 30));
    // Completed items never go back to "تحتاج توظيف"; they stay in المنتهي.
    const endMin = blk.startMin + dur;
    const collision = isSystem ? null : findLockedCollision(blk.startMin, endMin, collisionIntervals);
    const activeGuardConflict = collision?.hitsPrePrayerGuard && !blk.completed &&
      nowMin !== undefined && blk.startMin <= nowMin && nowMin < blk.startMin + Math.max(1, blk.durationMin);
    if (collision && !blk.completed && !activeGuardConflict) {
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
      deepWorkRanges.push([blk.startMin, endMin]);
    }
    placedBlocks.push({
      id: `placed_blk_${blk.id}`,
      kind: 'event',
      sourceId: blk.id,
      title: blk.categoryAr,
      emoji: blk.emojiPair || '📅',
      startMin: blk.startMin,
      endMin,
      durationMin: dur,
      completed: blk.completed,
      energyCategory: energy,
      subtitleAr: activeGuardConflict ? collision.reasonAr : blk.calendarTitle,
      ...(activeGuardConflict && { taskClash: true }),
      googleEventId: blk.googleEventId,
      googleCalendarId: blk.googleCalendarId,
      googleHtmlLink: blk.googleHtmlLink,
      allowOverlap: getEventOverlap(blk.googleEventId ?? blk.id),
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

  // 3. DayTasks before habits: timed ones claim their time, untimed and blocked ones go to the tray.
  placeDayTasks({
    timed: input.dayTasks ?? [], untimed: input.untimedDayTasks ?? [], collisionIntervals,
    remaining, prayers, plan, placedBlocks, unplacedBlocks, deepWorkRanges,
  });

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
  const earliestMin = roundUpTo5(Math.max(nowMin ?? plan.dayStartMin, plan.dayStartMin));
  const suggestionPool: FreeWindow[] = remaining.map((w) => ({ ...w }));
  for (const item of unplacedBlocks) {
    const itemEnergy = classifyScientificTaskEnergy(item.title);
    item.suggestedSlot = findNearestFreeSlot({
      // A point task (0 min) searches for its grid span; its stored length stays untouched.
      durationMin: item.habit?.reminderOnly ? 1 : item.dayTaskId ? Math.max(POINT_TASK_SPAN_MIN, item.durationMin) : item.durationMin,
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
    lockedBlocks: visibleRecoveryRest(lockedBlocks, placedBlocks),
    placedBlocks,
    unplacedBlocks,
    freeWindows,
    hardIntervals: habitHardIntervals(prayers, plan, profile, weekday ?? undefined),
  };
}

