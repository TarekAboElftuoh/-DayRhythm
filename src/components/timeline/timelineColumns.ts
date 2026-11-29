import type { CSSProperties } from 'react';

export interface ColumnRect {
  key: string;
  topPx: number;
  heightPx: number;
}

export interface ColumnSlot {
  col: number;
  cols: number;
}

/** Side-by-side columns for vertically overlapping rects (interval-graph clustering). */
export function assignColumns(rects: ColumnRect[]): Map<string, ColumnSlot> {
  const out = new Map<string, ColumnSlot>();
  const sorted = [...rects].sort((a, b) => a.topPx - b.topPx || b.heightPx - a.heightPx);
  let cluster: { key: string; col: number }[] = [];
  let colEnds: number[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    for (const c of cluster) out.set(c.key, { col: c.col, cols: colEnds.length });
    cluster = [];
    colEnds = [];
  };

  for (const r of sorted) {
    if (r.topPx >= clusterEnd) flush();
    let col = colEnds.findIndex((end) => end <= r.topPx);
    if (col === -1) col = colEnds.length;
    colEnds[col] = r.topPx + r.heightPx;
    cluster.push({ key: r.key, col });
    clusterEnd = Math.max(clusterEnd, r.topPx + r.heightPx);
  }
  flush();
  return out;
}

/** Hairline seam between side-by-side puzzle pieces. */
export const COLUMN_GAP_PX = 4;
/** Inner corner radius on the seam side, so neighbouring pieces interlock. */
const SEAM_RADIUS = '4px';

/** Physical right/width (container is RTL: column 0 sits on the right). Seam-side corners tighten. */
export function columnStyle(slot: ColumnSlot | undefined): CSSProperties {
  const { col, cols } = slot ?? { col: 0, cols: 1 };
  if (cols === 1) return { right: '4px', width: 'calc(100% - 8px)' };
  const half = COLUMN_GAP_PX / 2;
  const seamOnRight = col > 0;
  const seamOnLeft = col < cols - 1;
  return {
    right: `calc(${(col * 100) / cols}% + ${half}px)`,
    width: `calc(${100 / cols}% - ${COLUMN_GAP_PX}px)`,
    ...(seamOnRight ? { borderTopRightRadius: SEAM_RADIUS, borderBottomRightRadius: SEAM_RADIUS } : {}),
    ...(seamOnLeft ? { borderTopLeftRadius: SEAM_RADIUS, borderBottomLeftRadius: SEAM_RADIUS } : {}),
  };
}

export interface TimeSpanSlice {
  key: string;
  startMin: number;
  endMin: number;
  topPx: number;
  heightPx: number;
}

/** Height of a docked system pill; matches the background pill's fixed height. */
export const DOCKED_PILL_PX = 20;

export interface DockedSystemSlice<B extends TimeSpanSlice> {
  slice: B;
  /** Pill top, relative to its host card. */
  relTopPx: number;
}

export interface SplitSystemSlices<B extends TimeSpanSlice> {
  /** System slices that share a lane with user events (partial or comparable overlap, or unattached). */
  pooled: B[];
  /** Host card key → system slices docked inside it (envelop case: much shorter, fully inside). */
  docked: Map<string, DockedSystemSlice<B>[]>;
}

/**
 * Splits system slices into docked notches (fully inside one host, under half its length) and pooled
 * puzzle pieces. A docked slice never reaches the column pool, so the host keeps full width.
 */
export function splitSystemSlices<B extends TimeSpanSlice, A extends TimeSpanSlice>(
  systemSlices: B[],
  hostSlices: A[]
): SplitSystemSlices<B> {
  const pooled: B[] = [];
  const docked = new Map<string, DockedSystemSlice<B>[]>();
  for (const sys of systemSlices) {
    const overlapping = hostSlices.filter((h) => h.startMin < sys.endMin && sys.startMin < h.endMin);
    const host = overlapping.length === 1 ? overlapping[0] : null;
    const envelops =
      host !== null &&
      sys.startMin >= host.startMin &&
      sys.endMin <= host.endMin &&
      (sys.endMin - sys.startMin) * 2 < host.endMin - host.startMin;
    if (!host || !envelops) {
      pooled.push(sys);
      continue;
    }
    const relTopPx = Math.min(Math.max(0, sys.topPx - host.topPx), Math.max(0, host.heightPx - DOCKED_PILL_PX));
    const list = docked.get(host.key) ?? [];
    list.push({ slice: sys, relTopPx });
    docked.set(host.key, list);
  }
  return { pooled, docked };
}
