import { DailyRhythmPlan, PrayerTimeItem } from '../../types/dayrhythm';
import type { PrayerWindowProfile } from '../prayer/prayerWindows';
import { buildPrayerBlockedWindows } from '../hydration/prayerAwareScheduler';

/** Inclusive [start, end] minute-of-day pair. start > end means it wraps midnight. */
export type MinuteBlock = [number, number];

export interface SessionShiftResult {
  start: number;
  dur: number;
  shifted: boolean;
  conflict: boolean;
}

const DAY_MIN = 1440;
const MIN_FALLBACK_GAP_MIN = 5;

function splitWrapping(blocks: MinuteBlock[]): MinuteBlock[] {
  const out: MinuteBlock[] = [];
  for (const [s, e] of blocks) {
    if (s > e) {
      out.push([s, DAY_MIN], [0, e]);
    } else {
      out.push([s, e]);
    }
  }
  return out;
}

function overlapsAny(t: number, dur: number, blocks: MinuteBlock[]): boolean {
  const end = t + dur;
  return blocks.some(([s, e]) => t <= e && end > s);
}

/**
 * Moves a session forward to the first start that avoids every block.
 * If no start fits, uses the largest free gap in [start, windowEnd] when it is at least 5 min.
 * Otherwise reports a conflict and returns the original start and duration.
 */
export function shiftSessionAvoidingBlocks(
  start: number,
  dur: number,
  windowEnd: number,
  blocks: MinuteBlock[]
): SessionShiftResult {
  const split = splitWrapping(blocks);

  for (let t = start; t + dur <= windowEnd; t++) {
    if (!overlapsAny(t, dur, split)) {
      return { start: t, dur, shifted: t !== start, conflict: false };
    }
  }

  // Free gaps as half-open [gapStart, gapEnd) inside [start, windowEnd + 1).
  const gaps: MinuteBlock[] = [];
  const relevant = split
    .filter(([s, e]) => e >= start && s <= windowEnd)
    .sort((a, b) => a[0] - b[0]);
  let cursor = start;
  for (const [s, e] of relevant) {
    if (s > cursor) gaps.push([cursor, Math.min(s, windowEnd + 1)]);
    cursor = Math.max(cursor, e + 1);
  }
  if (cursor <= windowEnd) gaps.push([cursor, windowEnd + 1]);

  let bestStart = -1;
  let bestLen = 0;
  for (const [gs, ge] of gaps) {
    const len = ge - gs;
    if (len > bestLen) {
      bestLen = len;
      bestStart = gs;
    }
  }

  if (bestLen >= MIN_FALLBACK_GAP_MIN) {
    return { start: bestStart, dur: Math.min(dur, bestLen), shifted: true, conflict: false };
  }

  return { start, dur, shifted: false, conflict: true };
}

/**
 * Flexible slot search inside [windowStart, windowEnd]: first clean start at/after
 * `preferred` (right after a conflicting block), else the latest clean start before it,
 * else the largest free gap in the window.
 */
export function findFlexibleSessionSlot(
  preferred: number,
  dur: number,
  windowStart: number,
  windowEnd: number,
  blocks: MinuteBlock[]
): SessionShiftResult {
  const split = splitWrapping(blocks);
  for (let t = preferred; t + dur <= windowEnd; t++) {
    if (!overlapsAny(t, dur, split)) return { start: t, dur, shifted: t !== preferred, conflict: false };
  }
  for (let t = Math.min(preferred - 1, windowEnd - dur); t >= windowStart; t--) {
    if (!overlapsAny(t, dur, split)) return { start: t, dur, shifted: true, conflict: false };
  }
  return shiftSessionAvoidingBlocks(windowStart, dur, windowEnd, blocks);
}

/**
 * Builds the hard-block list for sunlight: obligatory prayer windows, sleep, and
 * caller-supplied item blocks (already filtered to isHardBlock events).
 */
export function buildSunlightHardBlocks(
  prayers: PrayerTimeItem[],
  profile: PrayerWindowProfile,
  weekday: number,
  sleep: MinuteBlock | null,
  items: MinuteBlock[]
): MinuteBlock[] {
  const blocks: MinuteBlock[] = buildPrayerBlockedWindows(prayers, profile, weekday).map(
    (w) => [w.startMin, w.endMin]
  );
  if (sleep) blocks.push(sleep);
  blocks.push(...items);
  return splitWrapping(blocks);
}

/** The day's post-Fajr rest and nap as inclusive blocks, so sun sessions stay clear of them. */
export function recoverySleepBlocks(plan: DailyRhythmPlan): MinuteBlock[] {
  return [
    [plan.postFajrStartMin, plan.postFajrDurationMin],
    [plan.qailulahStartMin, plan.qailulahDurationMin],
  ].flatMap(([start, duration]): MinuteBlock[] =>
    typeof start === 'number' && duration ? [[start, start + duration - 1]] : []
  );
}
