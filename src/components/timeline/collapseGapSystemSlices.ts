import { isDawnAnchorTitle } from './timeGridLayout';

const SYSTEM_ROW_PX = 22;
export const SYSTEM_PILL_PX = 20;

export interface SliceRect {
  startMin: number;
  endMin: number;
  topPx: number;
  heightPx: number;
  key: string;
}

/**
 * Collapses system micro-items inside tight gaps into a per-gap badge, while keeping
 * sunlight sessions visible in unfolded gaps regardless of mobile/desktop compact zoom.
 */
export function collapseGapSystemSlices<
  B extends SliceRect & { data: { id: string; title: string } },
  G extends SliceRect & { data: { folded?: boolean } },
  A extends Pick<SliceRect, 'startMin' | 'endMin'>,
>(
  bgSlices: readonly B[],
  gapSlices: readonly G[],
  activeSlices: readonly A[]
): { visibleBgSlices: B[]; gapSystemCounts: Map<string, number> } {
  const counts = new Map<string, number>();
  const collapsed = new Set<string>();
  const clampedTops = new Map<string, number>();
  for (const g of gapSlices) {
    const inGap = bgSlices.filter(
      (b) =>
        b.startMin >= g.startMin &&
        b.startMin < g.endMin &&
        !isDawnAnchorTitle(b.data.title) &&
        !activeSlices.some((a) => a.startMin < b.endMin && b.startMin < a.endMin)
    );
    const maxTop = Math.max(g.topPx, g.topPx + g.heightPx - SYSTEM_PILL_PX);
    const collapsible = g.data.folded ? inGap : inGap.filter((b) => !b.data.id.startsWith('sunlight_'));
    if (collapsible.length >= 1 && inGap.length * SYSTEM_ROW_PX + SYSTEM_PILL_PX > g.heightPx) {
      counts.set(g.key, collapsible.length);
      for (const b of collapsible) collapsed.add(b.key);
      for (const b of inGap) {
        if (!collapsed.has(b.key) && b.topPx > maxTop) clampedTops.set(b.key, maxTop);
      }
    } else if (inGap.length === 1 && inGap[0].topPx > maxTop) {
      clampedTops.set(inGap[0].key, maxTop);
    }
  }
  const visible = bgSlices
    .filter((b) => !collapsed.has(b.key))
    .map((b) => (clampedTops.has(b.key) ? { ...b, topPx: clampedTops.get(b.key)! } : b));
  return { visibleBgSlices: visible, gapSystemCounts: counts };
}
