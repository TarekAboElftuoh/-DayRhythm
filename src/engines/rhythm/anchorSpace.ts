/**
 * Space rules. A linked habit must fit in the free space that touches its anchor: a gap can never jump
 * over a prayer or sleep. Only a nap may be jumped, and a habit landing on one moves to right after it.
 */
import type { FreeWindow } from '../../types/dayrhythm';
import { clamp } from './constants';
import { findLockedCollision } from './timelineIntervals';
import type { LockedInterval } from './timelineTypes';
import type { AnchorSide } from './anchorMatrix';

export const OUT_OF_DAY: LockedInterval = { kind: 'sleep', startMin: 0, endMin: 0, reasonAr: 'يمتد خارج حدود اليوم' };

export interface AnchorSpaceInput {
  /** The anchor minute. */
  edgeMin: number;
  side: AnchorSide;
  gapMin: number;
  durationMin: number;
  /** Far end of the habits already stacked on this anchor and side. */
  stackAt?: number;
  /** From habitHardIntervals, minus whatever this habit is allowed to enter. */
  hard: LockedInterval[];
}

export interface AnchorSpaceFit {
  startMin: number;
  endMin: number;
  blocked: LockedInterval | null;
  /** Set when a nap pushed the habit to right after it, e.g. "بعد القيلولة". */
  afterNapAr?: string;
}

export function fitAtAnchor({ edgeMin, side, gapMin, durationMin, stackAt, hard }: AnchorSpaceInput): AnchorSpaceFit {
  const naps = hard.filter((i) => i.kind === 'nap');
  let afterNap: LockedInterval | null = null;
  let startMin: number;

  if (side === 'after') {
    startMin = Math.max(edgeMin + gapMin, stackAt ?? -Infinity);
    let nap: LockedInterval | null;
    while ((nap = findLockedCollision(startMin, startMin + durationMin, naps))) {
      startMin = nap.endMin;
      afterNap = nap;
    }
  } else {
    const limit = Math.min(edgeMin, stackAt ?? Infinity);
    startMin = Math.min(edgeMin - gapMin, stackAt ?? Infinity) - durationMin;
    const nap = findLockedCollision(startMin, startMin + durationMin, naps);
    // After the nap is only possible while the habit still ends before its anchor.
    if (nap && nap.endMin + durationMin <= limit && !findLockedCollision(nap.endMin, nap.endMin + durationMin, naps)) {
      startMin = nap.endMin;
      afterNap = nap;
    }
  }

  const endMin = startMin + durationMin;
  const fit = { startMin, endMin, ...(afterNap ? { afterNapAr: `بعد ${afterNap.labelAr ?? 'القيلولة'}` } : {}) };
  if (startMin < 0 || endMin > 1440) return { ...fit, blocked: OUT_OF_DAY };
  // The habit itself may touch nothing; the stretch back to the anchor may only contain naps.
  const [from, to] = side === 'after' ? [Math.min(edgeMin, startMin), endMin] : [startMin, Math.max(edgeMin, endMin)];
  const blocked =
    findLockedCollision(startMin, endMin, hard) ?? findLockedCollision(from, to, hard.filter((i) => i.kind !== 'nap'));
  return { ...fit, blocked };
}

export interface AnchorWindow { start: number; end: number; ideal: number; preferEnd: boolean }

/** First (or last, for end-hugging anchors) free window with room inside the anchor window. */
export function pickInAnchorWindow(
  windows: ReadonlyArray<FreeWindow>, pref: AnchorWindow, durationMin: number
): { winIdx: number; startMin: number } | null {
  if (pref.end <= pref.start) return null;
  const order = windows.map((_, i) => i);
  if (pref.preferEnd) order.reverse();
  for (const w of order) {
    const from = Math.max(windows[w].startMin, pref.start);
    const to = Math.min(windows[w].endMin, pref.end);
    if (to - from >= durationMin) return { winIdx: w, startMin: pref.preferEnd ? to - durationMin : from };
  }
  return null;
}

/** The free spot closest to the anchor window's ideal time. */
export function pickNearestWindow(
  windows: ReadonlyArray<FreeWindow>, pref: AnchorWindow, durationMin: number
): { winIdx: number; startMin: number } | null {
  const target = pref.preferEnd ? pref.ideal - durationMin : pref.ideal;
  let best: { winIdx: number; startMin: number } | null = null;
  for (let w = 0; w < windows.length; w++) {
    const { startMin, endMin } = windows[w];
    if (endMin - startMin < durationMin) continue;
    const candidate = clamp(target, startMin, endMin - durationMin);
    if (!best || Math.abs(candidate - target) < Math.abs(best.startMin - target)) best = { winIdx: w, startMin: candidate };
  }
  return best;
}
