const DAY_MIN = 1440;
/** Narrowest segment (about 6px on a phone) so point events stay visible. */
export const RIBBON_MIN_SPAN = 24;

const wrap = (min: number): number => ((min % DAY_MIN) + DAY_MIN) % DAY_MIN;

export interface RibbonPiece {
  startPct: number;
  widthPct: number;
  /** 0..1 share of this piece already elapsed. */
  fill: number;
}

export interface RibbonSpan {
  startMin: number;
  durationMin: number;
  /** Fill only an event that is running; a coming one stays bright and whole. */
  running: boolean;
}

export const dayPct = (min: number): number => (wrap(min) / DAY_MIN) * 100;

/** Place one event on the 24h ribbon, splitting it when it crosses midnight. */
export function ribbonSegment(span: RibbonSpan, nowMin: number): { pieces: RibbonPiece[]; progress: number } {
  const duration = Math.max(0, Math.min(DAY_MIN, span.durationMin));
  const length = Math.max(RIBBON_MIN_SPAN, duration);
  let start = wrap(span.startMin);
  // A short event near midnight is nudged inside the track instead of split.
  if (duration < RIBBON_MIN_SPAN) start = Math.min(start, DAY_MIN - length);

  let elapsed = 0;
  if (span.running && duration > 0) {
    let since = nowMin - wrap(span.startMin);
    if (since < 0 && wrap(span.startMin) + duration > DAY_MIN) since += DAY_MIN;
    elapsed = Math.max(0, Math.min(duration, since));
  }
  const progress = duration > 0 ? elapsed / duration : 0;

  const head = Math.min(length, DAY_MIN - start);
  const parts = [{ at: start, len: head, offset: 0 }, { at: 0, len: length - head, offset: head }];
  const pieces = parts
    .filter((p) => p.len > 0)
    .map((p) => ({
      startPct: (p.at / DAY_MIN) * 100,
      widthPct: (p.len / DAY_MIN) * 100,
      fill: Math.max(0, Math.min(1, (progress * length - p.offset) / p.len)),
    }));
  return { pieces, progress };
}
