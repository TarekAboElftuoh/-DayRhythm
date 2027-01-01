/**
 * Cascade replan with free-gap absorption, prayer/sleep/fixed-block hopping,
 * before/after preview diff, and single-step undo snapshot. Pure and read-only on inputs.
 */
import { isBackgroundPlacedItem } from './occupiedSchedule';
import { clampCascadeShift } from './cascadeShift';
import { mayShareTime, offsetIn, overlapGroups, sharesNow } from './overlapGroups';
import { isReminderItem } from './reminderPins';
import { isBlockingAnchor, type DayTimelineLockedBlock, type DayTimelinePlacedItem } from './timelineTypes';

export { applyCascadeTaskPatches, buildCascadeTaskPatches, type CascadeTaskPatch } from './cascadePatches';

export const DEFAULT_CASCADE_STEP_MIN = 5;
const MINUTES_PER_DAY = 1440;

interface ObstacleInterval { start: number; end: number; label: string; id?: string }

export interface CascadeReplanInput {
  readonly placedBlocks: ReadonlyArray<DayTimelinePlacedItem>;
  readonly lockedBlocks: ReadonlyArray<DayTimelineLockedBlock>;
  readonly nowMin: number;
  readonly shiftMin?: number;
  readonly stepMin?: number;
  readonly bedtimeMin?: number;
  readonly wakeMin?: number;
  readonly todayIso?: string;
}

export interface CascadeMoveItem {
  readonly item: DayTimelinePlacedItem;
  readonly prevStartMin: number;
  readonly nextStartMin: number;
  readonly durationMin: number;
  readonly deltaMin: number;
  readonly hoppedLocked: readonly string[];
}

export interface CascadeOverflowItem {
  readonly item: DayTimelinePlacedItem;
  readonly prevStartMin: number;
  readonly durationMin: number;
  readonly destination: 'tray' | 'tomorrow';
  readonly reasonAr: string;
}

export interface CascadeUndoEntry {
  readonly item: DayTimelinePlacedItem;
  readonly action: 'moved' | 'overflowed';
  readonly prevStartMin: number;
  readonly prevDurationMin: number;
  readonly prevAnchor?: DayTimelinePlacedItem['anchor'];
}

export interface CascadeUndoSnapshot { readonly createdAtMin: number; readonly shiftMin: number; readonly entries: readonly CascadeUndoEntry[] }

export interface CascadeReplanPlan {
  readonly shiftMin: number;
  readonly moves: readonly CascadeMoveItem[];
  readonly overflow: readonly CascadeOverflowItem[];
  readonly anchoredCount: number;
  readonly absorbedMin: number;
  readonly summaryAr: string;
  readonly undoSnapshot: CascadeUndoSnapshot;
}

const snapNearest = (min: number, step: number): number => Math.round(min / step) * step;
const snapUp = (min: number, step: number): number => Math.ceil(min / step) * step;
const isLiveMagnetHabit = (item: DayTimelinePlacedItem): boolean =>
  Boolean(item.kind === 'habit' && item.habit?.magnet && !item.isTodayOverride);

/** Google meetings involve other people: a shift goes around them (owner's choice). Only a direct drag or edit moves one. */
export function isFixedEvent(item: DayTimelinePlacedItem): boolean {
  if (item.kind !== 'event') return false;
  const b = item.scheduleBlock;
  return Boolean(item.googleEventId || b?.googleEventId || b?.isHardBlock || b?.isAnchor || b?.travelGroup === 'A_FIXED' || b?.isMidnightTail);
}

/** True for upcoming items that may shift during a guilt-free cascade (never prayers, sleep, fixed events or magnets). */
export const isFlexibleCascadeItem = (item: DayTimelinePlacedItem): boolean =>
  !(item.completed || isBackgroundPlacedItem(item) || isReminderItem(item) || isLiveMagnetHabit(item) || isFixedEvent(item));

const footDuration = (item: DayTimelinePlacedItem, stepMin: number): number =>
  item.dayTaskId && item.durationMin === 0 ? stepMin : Math.max(stepMin, snapUp(item.durationMin, stepMin));

function buildObstacles(input: CascadeReplanInput, fromMin: number, stepMin: number, moving: ReadonlySet<DayTimelinePlacedItem>): ObstacleInterval[] {
  const out: ObstacleInterval[] = [];
  for (const blk of input.lockedBlocks) {
    if (!isBlockingAnchor(blk)) continue;
    const s = ((blk.startMin % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
    const e = s + Math.max(1, blk.endMin - blk.startMin);
    if (e <= MINUTES_PER_DAY) out.push({ start: s, end: e, label: blk.titleAr });
    else {
      out.push({ start: s, end: MINUTES_PER_DAY, label: blk.titleAr });
      out.push({ start: 0, end: Math.min(MINUTES_PER_DAY, e - MINUTES_PER_DAY), label: blk.titleAr });
    }
  }
  const { bedtimeMin, wakeMin } = input;
  if (typeof bedtimeMin === 'number' && bedtimeMin > 0 && bedtimeMin < MINUTES_PER_DAY && (wakeMin === undefined || bedtimeMin > wakeMin)) {
    out.push({ start: bedtimeMin, end: MINUTES_PER_DAY, label: 'النوم الليلي' });
  }
  for (const p of input.placedBlocks) {
    if (isBackgroundPlacedItem(p) || isReminderItem(p) || moving.has(p)) continue;
    const end = Math.min(MINUTES_PER_DAY, p.startMin + footDuration(p, stepMin));
    if (end > fromMin) out.push({ start: p.startMin, end, label: p.title, id: p.id });
  }
  return out.sort((a, b) => a.start - b.start || a.end - b.end);
}

function placeForwardAvoidingObstacles(
  minStart: number,
  footDur: number,
  obstacles: readonly ObstacleInterval[],
  stepMin: number,
): { start: number; hopped: string[] } | null {
  let cand = snapUp(Math.max(0, minStart), stepMin);
  const hopped: string[] = [];
  for (let guard = 0; guard < 128; guard++) {
    if (cand + footDur > MINUTES_PER_DAY) return null;
    const hit = obstacles.find((ob) => ob.end > cand && ob.start < cand + footDur);
    if (!hit) return { start: cand, hopped };
    if (hit.label && !hopped.includes(hit.label)) hopped.push(hit.label);
    const jumped = snapUp(hit.end, stepMin);
    if (jumped <= cand) return null;
    cand = jumped;
  }
  return null;
}

function formatSummaryAr(movesCount: number, overflowCount: number, anchoredCount: number): string {
  if (movesCount === 0 && overflowCount === 0) return 'لا توجد مواعيد مرنة قادمة للإزاحة';
  const parts: string[] = [];
  if (movesCount > 0) parts.push(`إزاحة ${movesCount}`);
  if (anchoredCount > 0) parts.push(`ثبات ${anchoredCount} بفضل الفراغات`);
  if (overflowCount > 0) parts.push(`فائض ${overflowCount}`);
  return parts.join(' · ');
}

/** Plans a cascade shift over upcoming flexible blocks without mutating any input. */
export function planCascadeReplan(input: CascadeReplanInput): CascadeReplanPlan {
  const shiftMin = clampCascadeShift(input.shiftMin);
  const stepMin = Math.max(1, Math.round(input.stepMin ?? DEFAULT_CASCADE_STEP_MIN));
  const fromMin = Math.max(0, Math.round(input.nowMin));
  const footOf = (p: DayTimelinePlacedItem) => footDuration(p, stepMin);
  const flexible = input.placedBlocks
    .filter((p) => isFlexibleCascadeItem(p) && p.startMin >= fromMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const solid = input.placedBlocks.filter((p) => !isBackgroundPlacedItem(p) && !isReminderItem(p) && !flexible.includes(p));
  const fixed = solid.filter((p) => !p.completed && (isFixedEvent(p) || isLiveMagnetHabit(p)));
  const together = overlapGroups(flexible, footOf, stepMin);
  // Laid over something that never moves: they stay with it.
  const groups = together.filter((g) => !g.items.some((i) => fixed.some((p) => sharesNow(p, i, footOf))));
  const obstacles = buildObstacles(input, fromMin, stepMin, new Set(groups.flatMap((g) => g.items)));

  const moves: CascadeMoveItem[] = [];
  const overflow: CascadeOverflowItem[] = [];
  const entries: CascadeUndoEntry[] = [];
  let anchoredCount = flexible.length - groups.reduce((n, g) => n + g.items.length, 0);
  let absorbedMin = 0;
  let cursorEnd = -1;
  let prevOrigEnd = -1;

  for (let i = 0; i < groups.length; i++) {
    const group = groups[i];
    const { items, startMin, foot } = group;

    if (i > 0 && cursorEnd <= startMin) {
      const pendingPush = Math.max(0, cursorEnd - prevOrigEnd);
      if (pendingPush > 0) absorbedMin += pendingPush;
      anchoredCount += items.length;
      prevOrigEnd = Math.max(prevOrigEnd, startMin + foot);
      cursorEnd = Math.max(cursorEnd, startMin + foot);
      continue;
    }

    const desired = i === 0 ? snapNearest(startMin + shiftMin, stepMin) : snapUp(cursorEnd, stepMin);
    // A running or finished card they already lie over with permission is no obstacle to the group.
    const under = new Set(solid.filter((p) => items.some((m) => sharesNow(p, m, footOf)) && items.every((m) => mayShareTime(p, m))).map((p) => p.id));
    const placed = placeForwardAvoidingObstacles(desired, foot, obstacles.filter((o) => !o.id || !under.has(o.id)), stepMin);
    const undoBase = (item: DayTimelinePlacedItem) => ({
      item, prevStartMin: item.startMin, prevDurationMin: item.durationMin,
      prevAnchor: item.habit
        ? (input.todayIso ? item.habit.dailyOverrides?.[input.todayIso]?.anchor : undefined) ?? item.habit.anchor
        : undefined,
    });

    if (placed === null) {
      for (const item of items) {
        overflow.push({ item, prevStartMin: item.startMin, durationMin: item.durationMin, destination: 'tray', reasonAr: 'لا توجد مساحة متاحة قبل النوم أو نهاية اليوم' });
        entries.push({ ...undoBase(item), action: 'overflowed' });
      }
      continue;
    }

    if (i > 0) absorbedMin += Math.max(0, startMin - prevOrigEnd);
    if (placed.start > startMin) {
      for (const item of items) {
        const nextStartMin = placed.start + offsetIn(group, item, stepMin);
        moves.push({ item, prevStartMin: item.startMin, nextStartMin, durationMin: item.durationMin, deltaMin: nextStartMin - item.startMin, hoppedLocked: placed.hopped });
        entries.push({ ...undoBase(item), action: 'moved' });
      }
    } else {
      anchoredCount += items.length;
    }
    prevOrigEnd = Math.max(prevOrigEnd, startMin + foot);
    cursorEnd = Math.max(cursorEnd, placed.start + foot);
  }

  return {
    shiftMin, moves, overflow, anchoredCount, absorbedMin,
    summaryAr: formatSummaryAr(moves.length, overflow.length, anchoredCount),
    undoSnapshot: { createdAtMin: fromMin, shiftMin, entries },
  };
}
