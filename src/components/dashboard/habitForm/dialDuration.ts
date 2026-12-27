import type { HabitMagnet } from '../../../types/dayrhythm';
import { foldSpan } from '../../../engines/prayer/prayerSpans';
import type { DialWallBand } from './dialWalls';
import type { PrayerArc } from './useHabitMagnets';

export interface MinSpan { from: number; to: number }

/**
 * The minutes the habit really occupies on the 0..1440 axis: an "after" handle is the start, a "before" handle the end
 * (00:00 reads as 24:00). Same [start, start + dur) the placer checks against its walls.
 */
export function habitSpan(handle: number, dur: number, side: HabitMagnet['edge'] = 'after'): MinSpan {
  if (side === 'after') return { from: handle, to: handle + dur };
  const end = handle === 0 ? 1440 : handle;
  return { from: end - dur, to: end };
}

/** Walls that flag a conflict: every placer wall except Suhoor (asked at save), plus each prayer's guard + window folded to [0, 1440]. */
export function conflictWalls(bands: ReadonlyArray<DialWallBand>, arcs: ReadonlyArray<PrayerArc>): MinSpan[] {
  const prayers: MinSpan[] = arcs.flatMap((a) =>
    foldSpan(a.from, a.to).map(([from, to]) => ({ from, to }))
  );
  return [
    ...bands.filter((b) => b.kind !== 'suhoor').map((b) => ({ from: b.from, to: b.to })),
    ...prayers,
  ];
}

/** The parts of `span` inside a wall, merged. Non-empty exactly when the placer reports a collision. */
export function wallOverlaps(span: MinSpan, walls: ReadonlyArray<MinSpan>): MinSpan[] {
  const hits = walls
    .map((w) => ({ from: Math.max(span.from, w.from), to: Math.min(span.to, w.to) }))
    .filter((h) => h.to > h.from)
    .sort((a, b) => a.from - b.from);
  const out: MinSpan[] = [];
  for (const h of hits) {
    const last = out[out.length - 1];
    if (last && h.from <= last.to) last.to = Math.max(last.to, h.to);
    else out.push({ ...h });
  }
  return out;
}

/**
 * The drawn parts of a sector run `[from, to)`: everything outside the prayer blocks (guard + window).
 * Each prayer block is drawn on its own, so every seam next to it sits exactly on a magnet edge.
 */
export function outsidePrayers(from: number, to: number, arcs: ReadonlyArray<PrayerArc>): MinSpan[] {
  let pieces: MinSpan[] = [{ from, to }];
  for (const a of arcs) {
    for (const shift of [-1440, 0, 1440]) {
      const s = a.from + shift;
      const e = a.to + shift;
      pieces = pieces.flatMap((p) => (e <= p.from || s >= p.to ? [p] : [
        ...(s > p.from ? [{ from: p.from, to: s }] : []),
        ...(e < p.to ? [{ from: e, to: p.to }] : []),
      ]));
    }
  }
  return pieces;
}

/**
 * Magnet edges inside or touching another prayer block (long leads on short days): no tinted seam meets them,
 * so they are drawn as a hairline cut.
 */
export function buriedEdges(arcs: ReadonlyArray<PrayerArc>): number[] {
  const day = (m: number) => ((m % 1440) + 1440) % 1440;
  const inside = (m: number, a: PrayerArc) => [-1440, 0, 1440].some((s) => m >= a.from + s && m <= a.to + s);
  return [...new Set(arcs.flatMap((a) => [a.from, a.to].filter((m) => arcs.some((b) => b !== a && inside(m, b)))).map(day))];
}

/** Where a sector's icon sits: the middle of its largest drawn piece, never over a prayer block; null when none is drawn. */
export function sectorIconMin(from: number, to: number, arcs: ReadonlyArray<PrayerArc>): number | null {
  const pieces = outsidePrayers(from, to, arcs);
  if (pieces.length === 0) return null;
  const big = pieces.reduce((a, b) => (b.to - b.from > a.to - a.from ? b : a));
  return (big.from + big.to) / 2;
}
