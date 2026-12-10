import type { CSSProperties } from 'react';

export interface ColumnRect {
  key: string;
  topPx: number;
  heightPx: number;
}

export interface ColumnSlot {
  col: number;
  cols: number;
  abutStart?: boolean;
  abutEnd?: boolean;
}

/** Minimum visual height enforced in lane clustering so overlapping 5–15 min blocks never crush. */
export const MIN_LANE_HEIGHT_PX = 18;
/** Minimum host height required before docking system pills inside it. */
export const MIN_DOCK_HOST_PX = 44;

/** Side-by-side columns for vertically overlapping rects (interval-graph clustering). */
export function assignColumns(rects: ColumnRect[], minHeightPx = MIN_LANE_HEIGHT_PX): Map<string, ColumnSlot> {
  const out = new Map<string, ColumnSlot>();
  const sorted = [...rects]
    .map((r) => ({ ...r, visualH: Math.max(minHeightPx, r.heightPx) }))
    .sort((a, b) => a.topPx - b.topPx || b.visualH - a.visualH);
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
    colEnds[col] = r.topPx + r.visualH;
    cluster.push({ key: r.key, col });
    clusterEnd = Math.max(clusterEnd, r.topPx + r.visualH);
  }
  flush();
  return out;
}

/** Hairline seam between side-by-side puzzle pieces. */
export const COLUMN_GAP_PX = 4;
/** Inner corner radius on the seam side, so neighbouring pieces interlock. */
export const SEAM_RADIUS = '4px';

/** Flat corners where a block touches its back-to-back neighbour in the same lane. */
export function abutStyle(slot: ColumnSlot | undefined): CSSProperties {
  return {
    ...(slot?.abutStart ? { borderTopLeftRadius: SEAM_RADIUS, borderTopRightRadius: SEAM_RADIUS } : {}),
    ...(slot?.abutEnd ? { borderBottomLeftRadius: SEAM_RADIUS, borderBottomRightRadius: SEAM_RADIUS } : {}),
  };
}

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

/** The 2px line on the boundary two neighbouring pieces share; null when they are not neighbours. */
export function seamStyle(a?: ColumnSlot, b?: ColumnSlot): CSSProperties | null {
  if (!a || !b || a.cols !== b.cols || Math.abs(a.col - b.col) !== 1) return null;
  return { right: `calc(${(Math.max(a.col, b.col) * 100) / a.cols}% - 1px)`, width: '2px' };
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
 * Splits system slices into docked notches (fully inside one full-width, >=44px host, under half its
 * length) and pooled puzzle pieces. Sibling docked pills stagger by >= DOCKED_PILL_PX + 2.
 */
export function splitSystemSlices<B extends TimeSpanSlice, A extends TimeSpanSlice>(
  systemSlices: B[],
  hostSlices: A[],
  eligibleHostKeys?: Set<string>
): SplitSystemSlices<B> {
  const pooled: B[] = [];
  const docked = new Map<string, DockedSystemSlice<B>[]>();
  const hostByKey = new Map(hostSlices.map((h) => [h.key, h]));

  for (const sys of systemSlices) {
    const overlapping = hostSlices.filter((h) => h.startMin < sys.endMin && sys.startMin < h.endMin);
    const host = overlapping.length === 1 ? overlapping[0] : null;
    const canDockHost =
      host !== null &&
      host.heightPx >= MIN_DOCK_HOST_PX &&
      (!eligibleHostKeys || eligibleHostKeys.has(host.key));
    const envelops =
      canDockHost &&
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

  const stepPx = DOCKED_PILL_PX + 2;
  for (const [hostKey, list] of docked) {
    const host = hostByKey.get(hostKey)!;
    list.sort((a, b) => a.relTopPx - b.relTopPx || a.slice.startMin - b.slice.startMin);
    const maxFit = Math.max(1, Math.floor((host.heightPx + 2) / stepPx));
    if (list.length > maxFit) {
      for (const overflow of list.splice(maxFit)) pooled.push(overflow.slice);
    }
    let minTop = 0;
    for (const entry of list) {
      entry.relTopPx = Math.max(entry.relTopPx, minTop);
      minTop = entry.relTopPx + stepPx;
    }
    let maxBottom = host.heightPx;
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].relTopPx = Math.max(0, Math.min(list[i].relTopPx, maxBottom - DOCKED_PILL_PX));
      maxBottom = list[i].relTopPx - 2;
    }
  }

  return { pooled, docked };
}
