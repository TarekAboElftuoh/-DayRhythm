import { formatMinutes24h } from '../prayer/formatting';
import type { DailyRhythmPlan, FreeWindow, PrayerTimeItem } from '../../types/dayrhythm';
import { getFreeWindowPeriodLabelAr } from './freeWindows';
import { claimFreeInterval, mapMinutesToHabitAnchor } from './timelineHelpers';
import type { DayTimelineSuggestedSlot } from './timelineTypes';

const GRID_MIN = 5;

/**
 * Start inside [lo, hi] closest to `target`, on the 5-minute grid the time pickers use. The asked minute is kept
 * when it is itself free (the user chose it); null when no grid minute fits.
 */
export function nearestGridStart(lo: number, hi: number, target: number): number | null {
  if (hi < lo) return null;
  if (target >= lo && target <= hi) return target;
  const first = Math.ceil(lo / GRID_MIN) * GRID_MIN;
  const last = Math.floor(hi / GRID_MIN) * GRID_MIN;
  if (last < first) return null;
  return target < first ? first : last;
}

/**
 * Nearest valid slot for one unplaced item: the start closest to `targetStartMin` (earlier or later)
 * that fits the full duration inside a free window, never before `earliestMin`. Searches every
 * window of the day, so a full neighbourhood falls through to the nearest gap elsewhere.
 * Returns null when nothing fits (the UI then locks auto-place for that item).
 */
export function findNearestFreeSlot(params: {
  durationMin: number;
  targetStartMin: number;
  earliestMin: number;
  /** Hard ceiling for the slot's end (wind-down for deep focus, pre-bedtime cutoff for exercise). */
  latestEndMin?: number;
  remainingWindows: FreeWindow[];
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  claim?: boolean;
}): DayTimelineSuggestedSlot | null {
  const { targetStartMin, earliestMin, latestEndMin, remainingWindows, prayers, plan } = params;
  const dur = Math.max(1, Math.round(params.durationMin || 30));
  let bestDist = Infinity;
  let bestIdx = -1;
  let bestStart = 0;
  for (let i = 0; i < remainingWindows.length; i++) {
    const win = remainingWindows[i];
    const start = nearestGridStart(
      Math.max(win.startMin, earliestMin), Math.min(win.endMin, latestEndMin ?? Infinity) - dur, targetStartMin
    );
    if (start === null) continue;
    const dist = Math.abs(start - targetStartMin);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
      bestStart = start;
    }
  }
  if (bestIdx === -1) return null;
  if (params.claim) claimFreeInterval(remainingWindows, bestIdx, bestStart, dur, prayers, plan, 0);
  return {
    startMin: bestStart,
    endMin: bestStart + dur,
    time24: formatMinutes24h(bestStart),
    windowLabel: getFreeWindowPeriodLabelAr(bestStart, prayers, plan),
    suggestedAnchor: mapMinutesToHabitAnchor(bestStart, prayers, plan),
    scientificNoteAr: bestDist === 0 ? 'الوقت المطلوب متاح' : `أقرب نافذة متاحة (${bestDist} د من الموعد)`,
  };
}
