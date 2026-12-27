/**
 * Space rules. A linked habit must fit in the free space that touches its anchor: a gap can never jump
 * over a prayer or sleep. Only a nap may be jumped, and a habit landing on one moves to right after it.
 */
import type { FreeWindow } from '../../types/dayrhythm';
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
  dayEnd?: number;
  strictEdge?: boolean;
}

export interface AnchorSpaceFit {
  startMin: number;
  endMin: number;
  blocked: LockedInterval | null;
  /** Set when a nap pushed the habit to right after it, e.g. "بعد القيلولة". */
  afterNapAr?: string;
}

/** Preserve an exact duration when it fits. Only squeezed lengths lose the sub-five-minute remainder. */
export const elasticLength = (requested: number, available: number) =>
  available >= requested ? requested : Math.max(0, Math.floor(available / 5) * 5);

export function fitAtAnchor({ edgeMin, side, gapMin, durationMin, stackAt, hard, dayEnd = 1440, strictEdge }: AnchorSpaceInput): AnchorSpaceFit {
  const naps = strictEdge ? [] : hard.filter((i) => i.kind === 'nap');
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

  let endMin = startMin + durationMin;
  const boundary = side === 'after' ? startMin : endMin;
  const walls = hard.filter((w) => w.endMin > w.startMin);
  let space = side === 'after' ? dayEnd - boundary : boundary;
  for (const wall of walls) {
    if (side === 'after' && wall.endMin > boundary) space = Math.min(space, wall.startMin - boundary);
    if (side === 'before' && wall.startMin < boundary) space = Math.min(space, boundary - wall.endMin);
  }
  const length = elasticLength(durationMin, space);
  if (length > 0 && length < durationMin) {
    if (side === 'before') startMin = endMin - length;
    else endMin = startMin + length;
  }
  const fit = { startMin, endMin, ...(afterNap ? { afterNapAr: `بعد ${afterNap.labelAr ?? 'القيلولة'}` } : {}) };
  const [from, to] = side === 'after' ? [Math.min(edgeMin, startMin), endMin] : [startMin, Math.max(edgeMin, endMin)];
  const blocked = findLockedCollision(startMin, endMin, walls)
    ?? findLockedCollision(from, to, walls.filter((i) => i.kind !== 'nap'))
    ?? (startMin < 0 || endMin > dayEnd ? OUT_OF_DAY : null);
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
