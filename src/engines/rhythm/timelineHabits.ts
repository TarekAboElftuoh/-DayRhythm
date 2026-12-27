import type { HabitSunSessions } from '../../types/dayrhythm';
import { clampHabitDuration } from './habitLimits';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from './habitAnchors';
import { pickScientificFreeSlot } from './timelineHelpers';
import type { DailyRhythmPlan, DynamicHabit, FreeWindow, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { getHabitAnchorWindow } from './habitAnchors';
import { habitHardIntervals } from './anchorMatrix';
import { pickInAnchorWindow } from './anchorSpace';
import { byFlexiblePriority, isSkippedOnFasting } from './habitPriority';
import { habitPauseForPlan, isHabitPausedOrSkippedOn } from './habitPause';
import { isHabitCadenceDue } from './habitSchedule';
import { findLockedCollision } from './timelineIntervals';
import { habitFace, placeTimelinePinned, reserveRange } from './timelineMagnets';
import { claimFreeInterval, mapMinutesToHabitAnchor } from './timelineHelpers';
import { classifyScientificTaskEnergy, type DayTimelineLockedBlock, type DayTimelinePlacedItem, type DayTimelineUnplacedItem, type LockedInterval } from './timelineTypes';

export function placeTimelineHabits(params: {
  habits: DynamicHabit[];
  todayIso: string;
  weekday: number | null;
  prayers: PrayerTimeItem[];
  profile: LifeProfile;
  plan: DailyRhythmPlan;
  collisionIntervals: LockedInterval[];
  remaining: FreeWindow[];
  deepWorkRanges: Array<[number, number]>;
  placedBlocks: DayTimelinePlacedItem[];
  unplacedBlocks: DayTimelineUnplacedItem[];
  sunSessions?: HabitSunSessions;
}): void {
  const {
    habits, todayIso, weekday, prayers, profile, plan,
    collisionIntervals, remaining, deepWorkRanges, placedBlocks, unplacedBlocks, sunSessions,
  } = params;
  // 4. Evaluate active Dynamic Habits (strictly honoring anchor without forcing onto locked/fallback time)
  const pause = habitPauseForPlan(profile.habitPause, plan, todayIso);
  const activeHabits = habits.filter((h) => h.status === 'active' && !isHabitPausedOrSkippedOn(h, todayIso, pause));
  // Flexible tiers only ever claim time outside prayer, sleep, naps and Suhoor.
  for (const iv of habitHardIntervals(prayers, plan, profile, weekday ?? undefined)) {
    reserveRange(remaining, iv.startMin, iv.endMin, prayers, plan);
  }
  const pinnedIds = placeTimelinePinned({ ...params, habits: activeHabits });
  const dueHabits = activeHabits
    .filter((h) => !pinnedIds.has(h.id) && isHabitCadenceDue(h, todayIso, weekday) && !isSkippedOnFasting(h, plan))
    .sort(byFlexiblePriority);

  for (const habit of dueHabits) {
    const todayOv = todayIso ? habit.dailyOverrides?.[todayIso] : undefined;
    // A reminder looks for one free minute and takes none of it.
    const reminder = habit.reminderOnly === true;
    const dur = reminder ? 0 : clampHabitDuration(todayOv?.durationMin ?? habit.durationMin);
    const need = reminder ? 1 : dur;
    const completedToday = Boolean(todayIso && habit.completedDates.includes(todayIso));
    // Today's dragged slot may carry its own anchor so the period label follows the new slot.
    const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[todayOv?.anchor ?? habit.anchor];
    const face = habitFace(habit, anchorMeta.emoji);
    const energy = classifyScientificTaskEnergy(habit.title);

    // Completed habits never fall back into تحتاج توظيف; they stay placed as done (المنتهي).
    if (todayOv?.unplaced && !completedToday) {
      unplacedBlocks.push({
        id: `unplaced_habit_${habit.id}`,
        kind: 'habit',
        sourceId: habit.id,
        ...face,
        durationMin: dur,
        requestedStartMin: null,
        conflictKind: 'anchor_unavailable',
        conflictReasonAr: 'مؤجلة لليوم في قائمة التوظيف',
        suggestedSlot: null,
        habit,
      });
      continue;
    }

    const pushCompleted = (startMin: number, anchor = habit.anchor) =>
      placedBlocks.push({
        id: `placed_habit_${habit.id}`,
        kind: 'habit',
        sourceId: habit.id,
        ...face,
        startMin,
        endMin: startMin + dur,
        durationMin: dur,
        completed: true,
        energyCategory: energy,
        habitId: habit.id,
        anchor,
        habit,
      });

    if (habit.anchor === 'any-free-slot') {
      const picked = pickScientificFreeSlot({
        title: habit.title,
        durationMin: need,
        remainingWindows: remaining,
        prayers,
        plan,
        deepWorkRanges,
        claim: !reminder,
      });
      if (picked) {
        placedBlocks.push({
          id: `placed_habit_${habit.id}`,
          kind: 'habit',
          sourceId: habit.id,
          ...face,
          startMin: picked.startMin,
          endMin: picked.startMin + dur,
          durationMin: dur,
          completed: completedToday,
          energyCategory: energy,
          subtitleAr: anchorMeta.labelAr,
          habitId: habit.id,
          anchor: habit.anchor,
          habit,
        });
      } else if (completedToday) {
        pushCompleted(plan.dayStartMin);
      } else {
        unplacedBlocks.push({
          id: `unplaced_habit_${habit.id}`,
          kind: 'habit',
          sourceId: habit.id,
          ...face,
          durationMin: dur,
          requestedStartMin: null,
          conflictKind: 'anchor_unavailable',
          conflictReasonAr: 'لا توجد نافذة فراغ كافية اليوم',
          suggestedSlot: null,
          habit,
        });
      }
      continue;
    }

    const pref = getHabitAnchorWindow(habit.anchor, prayers, plan, profile, sunSessions, need);
    const picked = pref ? pickInAnchorWindow(remaining, pref, need) : null;
    const placedStart = picked?.startMin ?? null;
    const placedWinIdx = picked?.winIdx ?? -1;

    if (placedStart !== null && placedWinIdx !== -1) {
      const collision = findLockedCollision(placedStart, placedStart + need, collisionIntervals);
      if (!collision) {
        if (!reminder) {
          claimFreeInterval(remaining, placedWinIdx, placedStart, dur, prayers, plan, energy === 'deep_focus' ? 15 : 0);
          if (energy === 'deep_focus') deepWorkRanges.push([placedStart, placedStart + dur]);
        }
        placedBlocks.push({
          id: `placed_habit_${habit.id}`,
          kind: 'habit',
          sourceId: habit.id,
          ...face,
          startMin: placedStart,
          endMin: placedStart + dur,
          durationMin: dur,
          completed: completedToday,
          energyCategory: energy,
          subtitleAr: anchorMeta.labelAr,
          habitId: habit.id,
          anchor: habit.anchor,
          habit,
        });
        continue;
      }
    }

    // Cannot fit anchor cleanly or collides with locked block -> route to unplacedBlocks
    const anchorCollision = pref
      ? findLockedCollision(pref.start, Math.max(pref.start + dur, pref.end), collisionIntervals)
      : null;

    if (completedToday) {
      pushCompleted(pref ? pref.start : plan.dayStartMin);
      continue;
    }
    unplacedBlocks.push({
      id: `unplaced_habit_${habit.id}`,
      kind: 'habit',
      sourceId: habit.id,
      ...face,
      durationMin: dur,
      requestedStartMin: pref ? pref.start : null,
      conflictKind: anchorCollision ? anchorCollision.kind : 'anchor_unavailable',
      conflictReasonAr: anchorCollision
        ? anchorCollision.reasonAr
        : `المرتكز «${anchorMeta.labelAr}» ممتلئ أو لا يتسع للمدة`,
      suggestedSlot: null,
      habit,
    });
  }
}
