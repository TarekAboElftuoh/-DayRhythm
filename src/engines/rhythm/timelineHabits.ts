import type { HabitSunSessions } from '../../types/dayrhythm';
import { clamp } from './constants';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from './habitAnchors';
import { pickScientificFreeSlot } from './timelineHelpers';
import type { DailyRhythmPlan, DynamicHabit, FreeWindow, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { getHabitAnchorWindow } from './habitAnchors';
import { pushPastDawnBlocks } from './dawnGuard';
import { isHabitCadenceDue, parseHabitFixedMin } from './habitSchedule';
import { findLockedCollision } from './timelineIntervals';
import { placeTimelineMagnets } from './timelineMagnets';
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
  const activeHabits = habits.filter((h) => h.status === 'active');
  const dueHabits = activeHabits
    .filter((habit) => {
      if (!isHabitCadenceDue(habit, todayIso, weekday)) return false;
      if (habit.skipOnFasting && plan.isFastingToday) return false;
      return true;
    })
    .sort((a, b) => (a.anchor === 'any-free-slot' ? 1 : 0) - (b.anchor === 'any-free-slot' ? 1 : 0));

  const magnetIds = placeTimelineMagnets({ ...params, habits: activeHabits });

  for (const habit of dueHabits) {
    if (magnetIds.has(habit.id)) continue;
    const todayOv = todayIso ? habit.dailyOverrides?.[todayIso] : undefined;
    const dur = clamp(Math.round(todayOv?.durationMin ?? habit.durationMin ?? 30), 5, 240);
    const completedToday = Boolean(todayIso && habit.completedDates.includes(todayIso));
    // Today's dragged slot may carry its own anchor so the period label follows the new slot.
    const effAnchor = todayOv?.anchor ?? habit.anchor;
    const anchorMeta = DYNAMIC_HABIT_ANCHOR_LABELS[effAnchor];
    const fixedMin = parseHabitFixedMin(habit);
    // A wake-anchored fixed time keeps its slot unless it hits Suhoor, Fajr or post-Fajr sleep.
    const guardedFixedMin =
      fixedMin !== null && effAnchor === 'after-wake'
        ? pushPastDawnBlocks(fixedMin, dur, prayers, plan, profile)
        : fixedMin;
    const placeStartMin = typeof todayOv?.startMin === 'number' ? todayOv.startMin : guardedFixedMin;
    const isRealOverride = typeof todayOv?.startMin === 'number';
    const energy = classifyScientificTaskEnergy(habit.title);

    // Completed habits never fall back into تحتاج توظيف; they stay placed as done (المنتهي).
    if (todayOv?.unplaced && !completedToday) {
      unplacedBlocks.push({
        id: `unplaced_habit_${habit.id}`,
        kind: 'habit',
        sourceId: habit.id,
        title: habit.title,
        emoji: anchorMeta.emoji,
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
        title: habit.title,
        emoji: anchorMeta.emoji,
        startMin,
        endMin: startMin + dur,
        durationMin: dur,
        completed: true,
        energyCategory: energy,
        habitId: habit.id,
        anchor,
        habit,
      });

    if (placeStartMin !== null) {
      const ovStart = placeStartMin;
      const ovCollision = findLockedCollision(ovStart, ovStart + dur, collisionIntervals);
      if (!ovCollision) {
        const winIdx = remaining.findIndex((w) => ovStart >= w.startMin && ovStart + dur <= w.endMin);
        if (winIdx !== -1) {
          claimFreeInterval(
            remaining,
            winIdx,
            ovStart,
            dur,
            prayers,
            plan,
            energy === 'deep_focus' ? 15 : 0
          );
        }
        if (energy === 'deep_focus') {
          deepWorkRanges.push([ovStart, ovStart + dur]);
        }
        placedBlocks.push({
          id: `placed_habit_${habit.id}`,
          kind: 'habit',
          sourceId: habit.id,
          title: habit.title,
          emoji: anchorMeta.emoji,
          startMin: ovStart,
          endMin: ovStart + dur,
          durationMin: dur,
          completed: completedToday,
          energyCategory: energy,
          subtitleAr: isRealOverride ? `${anchorMeta.labelAr} · تعديل اليوم` : `${anchorMeta.labelAr} · وقت ثابت`,
          habitId: habit.id,
          anchor: effAnchor,
          isTodayOverride: isRealOverride,
          habit,
        });
        continue;
      }
      if (completedToday) {
        pushCompleted(ovStart);
        continue;
      }
      unplacedBlocks.push({
        id: `unplaced_habit_${habit.id}`,
        kind: 'habit',
        sourceId: habit.id,
        title: habit.title,
        emoji: anchorMeta.emoji,
        durationMin: dur,
        requestedStartMin: ovStart,
        conflictKind: ovCollision.kind,
        conflictReasonAr: ovCollision.reasonAr,
        suggestedSlot: null,
        habit,
      });
      continue;
    }

    if (habit.anchor === 'any-free-slot') {
      const picked = pickScientificFreeSlot({
        title: habit.title,
        durationMin: dur,
        remainingWindows: remaining,
        prayers,
        plan,
        deepWorkRanges,
        claim: true,
      });
      if (picked) {
        placedBlocks.push({
          id: `placed_habit_${habit.id}`,
          kind: 'habit',
          sourceId: habit.id,
          title: habit.title,
          emoji: anchorMeta.emoji,
          startMin: picked.startMin,
          endMin: picked.endMin,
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
          title: habit.title,
          emoji: anchorMeta.emoji,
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

    const pref = getHabitAnchorWindow(habit.anchor, prayers, plan, profile, sunSessions, dur);
    let placedStart: number | null = null;
    let placedWinIdx = -1;

    if (pref && pref.end > pref.start) {
      if (pref.preferEnd) {
        for (let w = remaining.length - 1; w >= 0; w--) {
          const ovS = Math.max(remaining[w].startMin, pref.start);
          const ovE = Math.min(remaining[w].endMin, pref.end);
          if (ovE - ovS >= dur) {
            placedWinIdx = w;
            placedStart = ovE - dur;
            break;
          }
        }
      } else {
        for (let w = 0; w < remaining.length; w++) {
          const ovS = Math.max(remaining[w].startMin, pref.start);
          const ovE = Math.min(remaining[w].endMin, pref.end);
          if (ovE - ovS >= dur) {
            placedWinIdx = w;
            placedStart = ovS;
            break;
          }
        }
      }
    }

    if (placedStart !== null && placedWinIdx !== -1) {
      const collision = findLockedCollision(placedStart, placedStart + dur, collisionIntervals);
      if (!collision) {
        claimFreeInterval(
          remaining,
          placedWinIdx,
          placedStart,
          dur,
          prayers,
          plan,
          energy === 'deep_focus' ? 15 : 0
        );
        if (energy === 'deep_focus') {
          deepWorkRanges.push([placedStart, placedStart + dur]);
        }
        placedBlocks.push({
          id: `placed_habit_${habit.id}`,
          kind: 'habit',
          sourceId: habit.id,
          title: habit.title,
          emoji: anchorMeta.emoji,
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
      title: habit.title,
      emoji: anchorMeta.emoji,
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
