import type { HabitMagnet } from '../../../types/dayrhythm';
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
  const prayers: MinSpan[] = [];
  for (const a of arcs) {
    for (const shift of [-1440, 0, 1440]) {
      const from = Math.max(0, a.from + shift);
      const to = Math.min(1440, a.to + shift);
      if (to > from) prayers.push({ from, to });
    }
  }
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
