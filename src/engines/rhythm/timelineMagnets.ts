import type { DailyRhythmPlan, DynamicHabit, FreeWindow, HabitSunSessions, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { FRIDAY_WEEKDAY } from '../prayer/prayerWindows';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from './habitAnchors';
import { magnetLabelAr, resolveMagnetSlots } from './habitMagnet';
import { claimFreeInterval } from './timelineHelpers';
import { classifyScientificTaskEnergy, type DayTimelinePlacedItem, type DayTimelineUnplacedItem } from './timelineTypes';

/** The habit's own emoji and bare name; the period's emoji only when the title has none. */
export function habitFace(habit: DynamicHabit, periodEmoji: string): { emoji: string; title: string } {
  const { emoji, cleanTitle } = splitLeadingEmoji(habit.title, periodEmoji);
  return { emoji, title: cleanTitle || habit.title };
}

/** Takes [start, end) out of every free window it touches. */
export function reserveRange(
  remaining: FreeWindow[], start: number, end: number, prayers: PrayerTimeItem[], plan: DailyRhythmPlan, bufferMin = 0
): void {
  for (let w = remaining.length - 1; w >= 0; w--) {
    const s = Math.max(remaining[w].startMin, start);
    const e = Math.min(remaining[w].endMin, end);
    if (e > s) claimFreeInterval(remaining, w, s, e - s, prayers, plan, bufferMin);
  }
}

/** Places magnet habits before flexible ones and reserves their time. Returns the ids it handled. */
export function placeTimelineMagnets(params: {
  habits: DynamicHabit[];
  todayIso: string;
  weekday: number | null;
  prayers: PrayerTimeItem[];
  profile: LifeProfile;
  plan: DailyRhythmPlan;
  remaining: FreeWindow[];
  deepWorkRanges: Array<[number, number]>;
  placedBlocks: DayTimelinePlacedItem[];
  unplacedBlocks: DayTimelineUnplacedItem[];
  sunSessions?: HabitSunSessions;
}): ReadonlySet<string> {
  const { habits, todayIso, weekday, prayers, plan, remaining, deepWorkRanges, placedBlocks, unplacedBlocks } = params;
  const slots = resolveMagnetSlots(params);

  for (const habit of habits) {
    const slot = slots.get(habit.id);
    if (!slot || !habit.magnet) continue;
    const durationMin = slot.endMin - slot.startMin;
    const startMin = Math.max(0, slot.startMin);
    const completed = habit.completedDates.includes(todayIso);
    const shared = {
      sourceId: habit.id,
      kind: 'habit' as const,
      ...habitFace(habit, DYNAMIC_HABIT_ANCHOR_LABELS[habit.anchor].emoji),
      durationMin,
      habit,
    };
    // A completed habit never goes back to تحتاج توظيف, even when its slot is blocked.
    if (slot.blocked && !completed) {
      unplacedBlocks.push({
        ...shared,
        id: `unplaced_habit_${habit.id}`,
        requestedStartMin: startMin,
        conflictKind: slot.blocked.kind,
        conflictReasonAr: slot.blocked.reasonAr,
        suggestedSlot: null,
      });
      continue;
    }
    const energy = classifyScientificTaskEnergy(habit.title);
    if (!slot.blocked) {
      reserveRange(remaining, startMin, slot.endMin, prayers, plan, energy === 'deep_focus' ? 15 : 0);
      if (energy === 'deep_focus') deepWorkRanges.push([startMin, slot.endMin]);
    }
    placedBlocks.push({
      ...shared,
      id: `placed_habit_${habit.id}`,
      startMin,
      endMin: startMin + durationMin,
      completed,
      energyCategory: energy,
      subtitleAr: `🧲 ${magnetLabelAr(habit.magnet, weekday === FRIDAY_WEEKDAY)}`,
      habitId: habit.id,
      anchor: habit.anchor,
    });
  }
  return new Set(slots.keys());
}
