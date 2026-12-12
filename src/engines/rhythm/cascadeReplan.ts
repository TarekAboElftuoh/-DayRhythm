/**
 * Guilt-free +15 min cascade replan with free-gap absorption, prayer/sleep/fixed-block hopping,
 * before/after preview diff, and single-step undo snapshot. Pure and read-only on inputs.
 */
import type { DayTask } from '../../types/rhythm/dayTask';
import { formatMinutes24h } from '../prayer/formatting';
import type { DayTaskSchedulePatch } from './dayTaskTimeline';
import { isBackgroundPlacedItem } from './occupiedSchedule';
import { isBlockingAnchor, type DayTimelineLockedBlock, type DayTimelinePlacedItem } from './timelineTypes';

export const DEFAULT_CASCADE_SHIFT_MIN = 15;
export const DEFAULT_CASCADE_STEP_MIN = 5;
const MINUTES_PER_DAY = 1440;

interface ObstacleInterval { start: number; end: number; label: string }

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
  readonly prevScheduledDate?: string;
  readonly prevScheduledTime?: string;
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

export interface CascadeTaskPatch { readonly id: string; readonly changes: DayTaskSchedulePatch }

const snapNearest = (min: number, step: number): number => Math.round(min / step) * step;
const snapUp = (min: number, step: number): number => Math.ceil(min / step) * step;
const isLiveMagnetHabit = (item: DayTimelinePlacedItem): boolean =>
  Boolean(item.kind === 'habit' && item.habit?.magnet && !item.isTodayOverride);

/** True for upcoming items that may shift during a guilt-free cascade (never prayers, sleep, fixed events or magnets). */
export function isFlexibleCascadeItem(item: DayTimelinePlacedItem): boolean {
  if (item.completed || isBackgroundPlacedItem(item) || isLiveMagnetHabit(item)) return false;
  if (item.kind === 'event') {
    const b = item.scheduleBlock;
    if (b?.isHardBlock || b?.isAnchor || b?.travelGroup === 'A_FIXED' || b?.isMidnightTail) return false;
  }
  return true;
}

const footDuration = (item: DayTimelinePlacedItem, stepMin: number): number =>
  item.dayTaskId && item.durationMin === 0 ? stepMin : Math.max(stepMin, snapNearest(item.durationMin, stepMin));

function buildObstacles(input: CascadeReplanInput, fromMin: number, stepMin: number): ObstacleInterval[] {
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
    if (isBackgroundPlacedItem(p) || (isFlexibleCascadeItem(p) && p.startMin >= fromMin)) continue;
    const end = Math.min(MINUTES_PER_DAY, p.startMin + footDuration(p, stepMin));
    if (end > fromMin) out.push({ start: p.startMin, end, label: p.title });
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

/** Plans a +15m cascade shift over upcoming flexible blocks without mutating any input. */
export function planCascadeReplan(input: CascadeReplanInput): CascadeReplanPlan {
  const shiftMin = Math.max(5, Math.round(input.shiftMin ?? DEFAULT_CASCADE_SHIFT_MIN));
  const stepMin = Math.max(1, Math.round(input.stepMin ?? DEFAULT_CASCADE_STEP_MIN));
  const fromMin = Math.max(0, Math.round(input.nowMin));
  const obstacles = buildObstacles(input, fromMin, stepMin);
  const candidates = input.placedBlocks
    .filter((p) => isFlexibleCascadeItem(p) && p.startMin >= fromMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);

  const moves: CascadeMoveItem[] = [];
  const overflow: CascadeOverflowItem[] = [];
  const entries: CascadeUndoEntry[] = [];
  let anchoredCount = 0;
  let absorbedMin = 0;
  let cursorEnd = -1;
  let prevOrigEnd = -1;

  for (let i = 0; i < candidates.length; i++) {
    const item = candidates[i];
    const footDur = footDuration(item, stepMin);
    const prevAnchor = item.habit
      ? (input.todayIso ? item.habit.dailyOverrides?.[input.todayIso]?.anchor : undefined) ?? item.habit.anchor
      : undefined;

    if (i > 0 && cursorEnd <= item.startMin) {
      const pendingPush = Math.max(0, cursorEnd - prevOrigEnd);
      if (pendingPush > 0) absorbedMin += pendingPush;
      anchoredCount += 1;
      prevOrigEnd = Math.max(prevOrigEnd, item.startMin + footDur);
      cursorEnd = Math.max(cursorEnd, item.startMin + footDur);
      continue;
    }

    const desired = i === 0 ? snapNearest(item.startMin + shiftMin, stepMin) : snapUp(cursorEnd, stepMin);
    const placed = placeForwardAvoidingObstacles(desired, footDur, obstacles, stepMin);
    const undoBase = {
      item, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor,
      prevScheduledDate: input.todayIso, prevScheduledTime: formatMinutes24h(item.startMin),
    };

    if (placed === null) {
      overflow.push({ item, prevStartMin: item.startMin, durationMin: item.durationMin, destination: 'tray', reasonAr: 'لا توجد مساحة متاحة قبل النوم أو نهاية اليوم' });
      entries.push({ ...undoBase, action: 'overflowed' });
      continue;
    }

    const deltaMin = placed.start - item.startMin;
    if (i > 0) absorbedMin += Math.max(0, item.startMin - prevOrigEnd);
    if (deltaMin > 0) {
      moves.push({ item, prevStartMin: item.startMin, nextStartMin: placed.start, durationMin: item.durationMin, deltaMin, hoppedLocked: placed.hopped });
      entries.push({ ...undoBase, action: 'moved' });
    } else {
      anchoredCount += 1;
    }
    prevOrigEnd = Math.max(prevOrigEnd, item.startMin + footDur);
    cursorEnd = Math.max(cursorEnd, placed.start + footDur);
  }

  return {
    shiftMin, moves, overflow, anchoredCount, absorbedMin,
    summaryAr: formatSummaryAr(moves.length, overflow.length, anchoredCount),
    undoSnapshot: { createdAtMin: fromMin, shiftMin, entries },
  };
}

/** Builds atomic DayTask schedule patches for applying a cascade replan plan. */
export function buildCascadeTaskPatches(
  plan: CascadeReplanPlan,
  opts: { todayIso: string; tomorrowIso?: string; overflowToTomorrow?: boolean },
): CascadeTaskPatch[] {
  const out: CascadeTaskPatch[] = [];
  for (const m of plan.moves) {
    if (m.item.dayTaskId) out.push({ id: m.item.dayTaskId, changes: { scheduledDate: opts.todayIso, scheduledTime: formatMinutes24h(m.nextStartMin), rolledOver: undefined } });
  }
  for (const o of plan.overflow) {
    if (!o.item.dayTaskId) continue;
    const scheduledDate = opts.overflowToTomorrow && opts.tomorrowIso ? opts.tomorrowIso : opts.todayIso;
    out.push({ id: o.item.dayTaskId, changes: { scheduledDate, scheduledTime: undefined, rolledOver: undefined } });
  }
  return out;
}

/** Builds atomic DayTask restore patches for a single-step undo of a cascade replan. */
export function buildCascadeUndoTaskPatches(snapshot: CascadeUndoSnapshot, todayIso: string): CascadeTaskPatch[] {
  return snapshot.entries
    .filter((e): e is CascadeUndoEntry & { item: { dayTaskId: string } } => Boolean(e.item.dayTaskId))
    .map((e) => ({
      id: e.item.dayTaskId,
      changes: { scheduledDate: e.prevScheduledDate ?? todayIso, scheduledTime: e.prevScheduledTime ?? formatMinutes24h(e.prevStartMin), rolledOver: undefined },
    }));
}

/** Pure helper applying a cascade patch list to a DayTask array (used for deterministic undo verification). */
export function applyCascadeTaskPatches(tasks: readonly DayTask[], patches: readonly CascadeTaskPatch[]): DayTask[] {
  if (patches.length === 0) return [...tasks];
  const byId = new Map(patches.map((p) => [p.id, p.changes] as const));
  return tasks.map((t) => { const ch = byId.get(t.id); return ch ? { ...t, ...ch } : t; });
}
