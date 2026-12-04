import type { DailyRhythmPlan, DynamicHabit, FreeWindow, HabitSunSessions, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { FRIDAY_WEEKDAY } from '../prayer/prayerWindows';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from './habitAnchors';
import { magnetLabelAr } from './habitMagnet';
import { resolvePinnedSlots, type PinnedSlot } from './habitPriority';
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

/** Places moved, fixed and linked habits before flexible ones and reserves their time. Returns the ids it handled. */
export function placeTimelinePinned(params: {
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
  const slots = resolvePinnedSlots(params);

  const subtitle = (habit: DynamicHabit, slot: PinnedSlot, anchorAr: string): string => {
    if (slot.tier === 'moved') return `${anchorAr} · تعديل اليوم`;
    if (slot.tier === 'fixed') return `${anchorAr} · وقت ثابت`;
    return `🧲 ${slot.afterNapAr ?? magnetLabelAr(habit.magnet!, weekday === FRIDAY_WEEKDAY)}`;
  };

  for (const habit of habits) {
    const slot = slots.get(habit.id);
    if (!slot) continue;
    const anchor = slot.tier === 'linked' ? habit.anchor : habit.dailyOverrides?.[todayIso]?.anchor ?? habit.anchor;
    const meta = DYNAMIC_HABIT_ANCHOR_LABELS[anchor];
    const durationMin = slot.endMin - slot.startMin;
    const startMin = Math.max(0, slot.startMin);
    const completed = habit.completedDates.includes(todayIso);
    const shared = { sourceId: habit.id, kind: 'habit' as const, ...habitFace(habit, meta.emoji), durationMin, habit };
    // A completed habit never goes back to تحتاج توظيف, even when its slot is blocked.
    if (slot.blocked && !completed) {
      unplacedBlocks.push({
        ...shared,
        id: `unplaced_habit_${habit.id}`,
        requestedStartMin: slot.blocked.kind === 'anchor_unavailable' ? null : startMin,
        conflictKind: slot.blocked.kind,
        conflictReasonAr: slot.blocked.reasonAr,
        overlapWithId: slot.blocked.habitId,
        suggestedSlot: null,
      });
      continue;
    }
    const energy = classifyScientificTaskEnergy(habit.title);
    if (!slot.blocked && !habit.reminderOnly) {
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
      subtitleAr: subtitle(habit, slot, meta.labelAr),
      habitId: habit.id,
      anchor,
      isTodayOverride: slot.tier === 'moved',
    });
  }
  return new Set(slots.keys());
}
