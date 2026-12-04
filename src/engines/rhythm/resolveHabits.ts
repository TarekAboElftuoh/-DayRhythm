import { clampHabitDuration } from './habitLimits';
import { computeFreeWindows, getFreeWindowPeriodLabelAr } from './freeWindows';
import type { ResolveHabitsForDayInput } from './habitAnchors';
import type { DynamicHabit, FreeWindow, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { formatMinutes24h } from '../prayerEngine';
import { getHabitAnchorWindow, resolveWeekdayFromIso } from './habitAnchors';
import { habitHardIntervals } from './anchorMatrix';
import { pickInAnchorWindow, pickNearestWindow } from './anchorSpace';
import { byFlexiblePriority, isSkippedOnFasting, resolvePinnedSlots } from './habitPriority';
import { isHabitCadenceDue } from './habitSchedule';
import { DEFAULT_LIFE_PROFILE } from './constants';
import { mapMinutesToHabitAnchor, pickScientificFreeSlot } from './timelineHelpers';
import { flexibleAddedToday, trimWindowsBefore } from './habitAddedToday';
import { reserveRange } from './timelineMagnets';

export function resolveHabitsForDay(input: ResolveHabitsForDayInput): ResolvedHabitPlacement[] {
  const { habits, prayers, plan, profile, occupiedBlocks, calendarEvents, todayIso, timeZone, sunSessions } =
    input;
  const activeHabits = habits.filter((h) => h.status === 'active');
  if (activeHabits.length === 0) return [];

  const weekday = input.weekday ?? resolveWeekdayFromIso(todayIso);
  const minHabitDur = activeHabits.reduce(
    (min, h) => Math.min(min, clampHabitDuration(h.durationMin || 30)),
    20
  );
  const baseWindows = input.freeWindows
    ? input.freeWindows.map((w) => ({ ...w }))
    : computeFreeWindows({
        prayers,
        plan,
        profile,
        occupiedBlocks,
        calendarEvents,
        todayIso,
        timeZone,
        minGapMinutes: Math.min(20, minHabitDur),
      });

  const remaining: FreeWindow[] = baseWindows.map((w) => ({ ...w }));
  const results = new Array<ResolvedHabitPlacement>(activeHabits.length);

  const dueIndices: number[] = [];
  for (let i = 0; i < activeHabits.length; i++) {
    const habit = activeHabits[i];
    const completedToday = Boolean(todayIso && habit.completedDates.includes(todayIso));
    if (!isHabitCadenceDue(habit, todayIso, weekday)) {
      results[i] = {
        habit,
        dueToday: false,
        completedToday,
        skippedReasonAr: 'غير مجدولة اليوم',
        slot: null,
        isFallbackSlot: false,
        isFlexibleUnplaced: false,
      };
      continue;
    }
    if (input.pausedHabitIds?.has(habit.id)) {
      results[i] = {
        habit,
        dueToday: false,
        completedToday,
        skippedReasonAr: 'مؤجلة أثناء السفر',
        slot: null,
        isFallbackSlot: false,
        isFlexibleUnplaced: false,
      };
      continue;
    }
    if (isSkippedOnFasting(habit, plan)) {
      results[i] = {
        habit,
        dueToday: false,
        completedToday,
        skippedReasonAr: 'مؤجلة في يوم الصيام',
        slot: null,
        isFallbackSlot: false,
        isFlexibleUnplaced: false,
      };
      continue;
    }
    dueIndices.push(i);
  }

  const pinned = resolvePinnedSlots({ ...input, weekday, sunSessions });
  const habitZone = timeZone ?? profile?.currentTimeZone ?? 'Africa/Cairo';
  const addedToday = flexibleAddedToday(activeHabits, todayIso, habitZone);
  // Moved, fixed and linked habits claim first, then general period, then any free time, then those added today.
  const rank = (h: DynamicHabit) => (pinned.has(h.id) ? 0 : addedToday.has(h) ? 2 : 1);
  const addedAt = (i: number) => addedToday.get(activeHabits[i]) ?? 0;
  dueIndices.sort((a, b) => {
    const [x, y] = [activeHabits[a], activeHabits[b]];
    return rank(x) - rank(y) || addedAt(a) - addedAt(b) || byFlexiblePriority(x, y) || a - b;
  });

  // Flexible tiers only ever claim time outside prayer, sleep, naps, Suhoor and the pinned habits.
  for (const iv of habitHardIntervals(prayers, plan, profile ?? DEFAULT_LIFE_PROFILE, weekday ?? undefined)) {
    reserveRange(remaining, iv.startMin, iv.endMin, prayers, plan);
  }
  for (const slot of pinned.values()) {
    if (!slot.blocked) reserveRange(remaining, slot.startMin, slot.endMin, prayers, plan);
  }

  const claimFromInterval = (winIdx: number, startMin: number, durationMin: number) => {
    const win = remaining[winIdx];
    const endMin = startMin + durationMin;
    const replacements: FreeWindow[] = [];
    if (startMin - win.startMin >= 1) {
      replacements.push({
        startMin: win.startMin,
        endMin: startMin,
        durationMin: startMin - win.startMin,
        label: win.label,
      });
    }
    if (win.endMin - endMin >= 1) {
      replacements.push({
        startMin: endMin,
        endMin: win.endMin,
        durationMin: win.endMin - endMin,
        label: getFreeWindowPeriodLabelAr(endMin, prayers, plan),
      });
    }
    remaining.splice(winIdx, 1, ...replacements);
    return {
      startMin,
      endMin,
      time24: formatMinutes24h(startMin),
      windowLabel: getFreeWindowPeriodLabelAr(startMin, prayers, plan),
    };
  };

  // Relabel only when the start left the habit's own window (keeps wake/sleep/sun anchors).
  const movedAnchor = (habit: DynamicHabit, startMin: number) => {
    const own = getHabitAnchorWindow(habit.anchor, prayers, plan, profile, sunSessions);
    return own && startMin >= own.start && startMin <= own.end
      ? undefined
      : mapMinutesToHabitAnchor(startMin, prayers, plan);
  };

  for (const idx of dueIndices) {
    const habit = activeHabits[idx];
    const completedToday = Boolean(todayIso && habit.completedDates.includes(todayIso));
    const todayOv = todayIso ? habit.dailyOverrides?.[todayIso] : undefined;
    const dur = clampHabitDuration(todayOv?.durationMin ?? habit.durationMin);

    // Same picker and same trimmed windows as the timeline, so both give one time.
    const floorMin = addedToday.get(habit);
    if (floorMin !== undefined) {
      trimWindowsBefore(remaining, floorMin, prayers, plan);
      const picked = pickScientificFreeSlot({ title: habit.title, durationMin: dur, remainingWindows: remaining, prayers, plan, claim: true });
      results[idx] = {
        habit,
        dueToday: true,
        completedToday,
        slot: picked && { startMin: picked.startMin, endMin: picked.endMin, time24: picked.time24, windowLabel: picked.windowLabel },
        isFallbackSlot: false,
        isFlexibleUnplaced: !picked,
      };
      continue;
    }

    if (todayOv?.unplaced) {
      results[idx] = {
        habit,
        dueToday: true,
        completedToday,
        slot: null,
        isFallbackSlot: false,
        isFlexibleUnplaced: true,
      };
      continue;
    }

    const exact = pinned.get(habit.id);
    if (exact) {
      const { startMin, endMin, blocked } = exact;
      results[idx] = {
        habit,
        dueToday: true,
        completedToday,
        slot: blocked ? null : { startMin, endMin, time24: formatMinutes24h(startMin), windowLabel: getFreeWindowPeriodLabelAr(startMin, prayers, plan) },
        isFallbackSlot: false,
        isFlexibleUnplaced: Boolean(blocked),
        skippedReasonAr: blocked?.reasonAr,
        labelAr: exact.afterNapAr,
        activeAnchor: blocked || exact.tier === 'linked' ? undefined : todayOv?.anchor ?? movedAnchor(habit, startMin),
      };
      continue;
    }

    const pref = getHabitAnchorWindow(habit.anchor, prayers, plan, profile, sunSessions);

    const inside = pref ? pickInAnchorWindow(remaining, pref, dur) : null;
    let chosenWinIdx = inside?.winIdx ?? -1;
    let chosenStart = inside?.startMin ?? 0;
    let isFallbackSlot = false;

    if (!inside) {
      if (!pref) {
        chosenWinIdx = remaining.findIndex((w) => w.durationMin >= dur);
        chosenStart = remaining[chosenWinIdx]?.startMin ?? 0;
      } else {
        const near = pickNearestWindow(remaining, pref, dur);
        if (near) {
          chosenWinIdx = near.winIdx;
          chosenStart = near.startMin;
          isFallbackSlot = true;
        }
      }
    }

    if (chosenWinIdx !== -1) {
      results[idx] = {
        habit,
        dueToday: true,
        completedToday,
        slot: claimFromInterval(chosenWinIdx, chosenStart, dur),
        isFallbackSlot,
        isFlexibleUnplaced: false,
        activeAnchor: isFallbackSlot ? movedAnchor(habit, chosenStart) : undefined,
      };
    } else {
      results[idx] = {
        habit,
        dueToday: true,
        completedToday,
        slot: null,
        isFallbackSlot: false,
        isFlexibleUnplaced: true,
      };
    }
  }

  return results;
}

