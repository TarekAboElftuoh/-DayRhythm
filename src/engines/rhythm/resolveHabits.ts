import { clamp } from './constants';
import { clampHabitDuration } from './habitLimits';
import { computeFreeWindows, getFreeWindowPeriodLabelAr } from './freeWindows';
import type { ResolveHabitsForDayInput } from './habitAnchors';
import {
  CreativeActivityItem, CreativeActivityPlacement, CreativeCadence, DailyRhythmPlan,
  DynamicHabit, DynamicHabitAnchor, FreeTimeSlot, FreeWindow, GeoLocation,
  GoogleCalendarEventItem, GoogleTaskItem, HydrationScheduleSlot, LifeProfile,
  MedicationFastingPolicy, MedicationItem, MemoryCategory, MemoryItem, PrayerTimeItem,
  ResolvedHabitPlacement, ScheduleBlock, SeasonalSleepGuidance, SeasonalSleepMode,
  SeasonalSleepPhase, SeasonalSleepPlan, TodayCalendarMeta, TomorrowAlertInfo, WeatherHydrationInfo,
} from '../../types/dayrhythm';
import {
  calculateEgyptianPrayerTimes, formatMinutes12h, formatMinutes24h,
  formatTime24To12h, getSpecialFastDay, parseIsoToTimeZoneInfo,
} from '../prayerEngine';
import { getHabitAnchorWindow, resolveWeekdayFromIso } from './habitAnchors';
import { isHabitCadenceDue, parseHabitFixedMin } from './habitSchedule';
import { mapMinutesToHabitAnchor, pickScientificFreeSlot } from './timelineHelpers';
import { flexibleAddedToday, trimWindowsBefore } from './habitAddedToday';
import { resolveMagnetSlots } from './habitMagnet';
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
    if (habit.skipOnFasting && plan.isFastingToday) {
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

  const magnetSlots = resolveMagnetSlots({ ...input, weekday, sunSessions });
  const habitZone = timeZone ?? profile?.currentTimeZone ?? 'Africa/Cairo';
  const addedToday = flexibleAddedToday(activeHabits, todayIso, habitZone);
  // Magnets claim their time first, then anchor-specific habits, then `'any-free-slot'`, then those added today.
  const rank = (h: DynamicHabit) =>
    magnetSlots.has(h.id) ? 0 : addedToday.has(h) ? 3 : h.anchor === 'any-free-slot' ? 2 : 1;
  const addedAt = (i: number) => addedToday.get(activeHabits[i]) ?? 0;
  dueIndices.sort((a, b) => rank(activeHabits[a]) - rank(activeHabits[b]) || addedAt(a) - addedAt(b) || a - b);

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

    const magnet = magnetSlots.get(habit.id);
    if (magnet) {
      const { startMin, endMin, blocked } = magnet;
      if (!blocked) reserveRange(remaining, startMin, endMin, prayers, plan);
      const slot = blocked
        ? null
        : { startMin, endMin, time24: formatMinutes24h(startMin), windowLabel: getFreeWindowPeriodLabelAr(startMin, prayers, plan) };
      results[idx] = { habit, dueToday: true, completedToday, slot, isFallbackSlot: false, isFlexibleUnplaced: !slot };
      continue;
    }

    // Same precedence as the timeline: today override, then permanent fixed time.
    const ovStart = todayOv?.startMin ?? parseHabitFixedMin(habit);
    if (ovStart !== null) {
      const ovWinIdx = remaining.findIndex(
        (w) => ovStart >= w.startMin && ovStart + dur <= w.endMin
      );
      // A dragged time is always honored, even on busy time; a fixed time needs a free window.
      if (ovWinIdx !== -1 || typeof todayOv?.startMin === 'number') {
        if (ovWinIdx === -1) reserveRange(remaining, ovStart, ovStart + dur, prayers, plan);
        results[idx] = {
          habit,
          dueToday: true,
          completedToday,
          slot: ovWinIdx !== -1 ? claimFromInterval(ovWinIdx, ovStart, dur) : {
            startMin: ovStart, endMin: ovStart + dur,
            time24: formatMinutes24h(ovStart), windowLabel: getFreeWindowPeriodLabelAr(ovStart, prayers, plan),
          },
          isFallbackSlot: false,
          isFlexibleUnplaced: false,
          activeAnchor: todayOv?.anchor ?? movedAnchor(habit, ovStart),
        };
        continue;
      }
    }

    const pref = getHabitAnchorWindow(habit.anchor, prayers, plan, profile, sunSessions);

    let chosenWinIdx = -1;
    let chosenStart = 0;
    let isFallbackSlot = false;

    if (pref && pref.end > pref.start) {
      if (pref.preferEnd) {
        for (let w = remaining.length - 1; w >= 0; w--) {
          const win = remaining[w];
          const ovS = Math.max(win.startMin, pref.start);
          const ovE = Math.min(win.endMin, pref.end);
          if (ovE - ovS >= dur) {
            chosenWinIdx = w;
            chosenStart = ovE - dur;
            break;
          }
        }
      } else {
        for (let w = 0; w < remaining.length; w++) {
          const win = remaining[w];
          const ovS = Math.max(win.startMin, pref.start);
          const ovE = Math.min(win.endMin, pref.end);
          if (ovE - ovS >= dur) {
            chosenWinIdx = w;
            chosenStart = ovS;
            break;
          }
        }
      }
    }

    if (chosenWinIdx === -1) {
      if (!pref) {
        for (let w = 0; w < remaining.length; w++) {
          if (remaining[w].durationMin >= dur) {
            chosenWinIdx = w;
            chosenStart = remaining[w].startMin;
            break;
          }
        }
      } else {
        let bestDist = Infinity;
        for (let w = 0; w < remaining.length; w++) {
          const win = remaining[w];
          if (win.endMin - win.startMin < dur) continue;
          const targetAnchor = pref.preferEnd ? pref.ideal - dur : pref.ideal;
          const candStart = clamp(targetAnchor, win.startMin, win.endMin - dur);
          const dist = Math.abs(candStart - targetAnchor);
          if (dist < bestDist) {
            bestDist = dist;
            chosenWinIdx = w;
            chosenStart = candStart;
          }
        }
        if (chosenWinIdx !== -1) {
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

