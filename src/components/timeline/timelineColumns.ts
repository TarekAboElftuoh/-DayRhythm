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

export const COLUMN_GAP_PX = 5;

/** Physical right/width (container is RTL: column 0 sits on the right). */
export function columnStyle(slot: ColumnSlot | undefined): { right: string; width: string } {
  const { col, cols } = slot ?? { col: 0, cols: 1 };
  if (cols === 1) return { right: '4px', width: 'calc(100% - 8px)' };
  const half = COLUMN_GAP_PX / 2;
  return {
    right: `calc(${(col * 100) / cols}% + ${half}px)`,
    width: `calc(${100 / cols}% - ${COLUMN_GAP_PX}px)`,
  };
}
