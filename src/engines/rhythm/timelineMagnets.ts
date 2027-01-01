import type { DailyRhythmPlan, DynamicHabit, FreeWindow, HabitSunSessions, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { FRIDAY_WEEKDAY } from '../prayer/prayerWindows';
import { splitLeadingEmoji } from '../../services/api/blockDisplay';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from './habitAnchors';
import { magnetLabelAr } from './habitMagnet';
import { clashesWithEvent } from './eventClash';
import { resolvePinnedSlots, type PinnedSlot } from './habitPriority';
import { sleepHabitWindow } from './sleepHabitWindow';
import { claimFreeInterval } from './timelineHelpers';
import { classifyScientificTaskEnergy, type DayTimelineLockedBlock, type DayTimelinePlacedItem, type DayTimelineUnplacedItem } from './timelineTypes';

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
        suggestedSlot: null,
      });
      continue;
    }
    const energy = classifyScientificTaskEnergy(habit.title);
    const night = slot.occurrenceIso ? sleepHabitWindow(todayIso, slot.endMin, 0, durationMin) : undefined;
    const lastDate = night?.slices[night.slices.length - 1]?.dateIso;
    if (!slot.blocked && !habit.reminderOnly) {
      const endHere = night
        ? night.slices.find((s) => s.dateIso === todayIso)?.endMin
        : slot.endMin;
      if (endHere !== undefined) reserveRange(remaining, startMin, endHere, prayers, plan, energy === 'deep_focus' ? 15 : 0);
      if (energy === 'deep_focus') deepWorkRanges.push([startMin, slot.endMin]);
    }
    const clashes = !completed && !habit.reminderOnly &&
      clashesWithEvent(placedBlocks, startMin, startMin + durationMin, habit.lockMerge);
    placedBlocks.push({
      ...shared,
      id: `placed_habit_${habit.id}`,
      startMin,
      endMin: startMin + durationMin,
      completed,
      energyCategory: energy,
      occurrenceIso: slot.occurrenceIso,
      subtitleAr: [subtitle(habit, slot, meta.labelAr), lastDate !== todayIso && lastDate].filter(Boolean).join(' · '),
      habitId: habit.id,
      anchor,
      isTodayOverride: slot.tier === 'moved',
      ...(clashes && { taskClash: true }),
    });
  }
  return new Set(slots.keys());
}

/** Leave only the visible portions of recovery rest after the higher-priority prayer links are placed. */
export function visibleRecoveryRest(locked: DayTimelineLockedBlock[], placed: DayTimelinePlacedItem[]) {
  const rest = locked.find((block) => block.kind === 'post_fajr_sleep');
  if (!rest) return locked;
  const links = placed.filter((p) => {
    const h = p.habit;
    return h?.magnet && !h.fixedTime24 && !p.isTodayOverride && !h.magnet.untilPeriod && !h.reminderOnly &&
      ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'].includes(h.magnet.period) &&
      p.startMin < rest.endMin && p.endMin > rest.startMin;
  });
  if (!links.length) return locked;
  let cursor = rest.startMin;
  const parts: DayTimelineLockedBlock[] = [];
  function append(endMin: number) {
    if (endMin > cursor) parts.push({ ...rest!, id: parts.length ? rest!.id + '_' + cursor : rest!.id,
      startMin: cursor, endMin, durationMin: endMin - cursor });
  }
  for (const link of links.sort((a, b) => a.startMin - b.startMin)) {
    append(link.startMin);
    cursor = Math.max(cursor, link.endMin);
  }
  append(rest.endMin);
  return [...locked.filter((block) => block !== rest), ...parts].sort((a, b) => a.startMin - b.startMin);
}
