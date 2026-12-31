import { useMemo } from 'react';
import type { DockedSystemView } from './TimeBlockCard';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import type { BackgroundGridItem, PositionedSlice } from './types';
import { DOCKED_PILL_PX, splitSystemSlices, type ColumnSlot } from './timelineColumns';
import { layoutPuzzle, ROW_HOST_MAX_PX, TITLE_ROWS_PX, type MoreGroup, type Piece, type PuzzleRect } from './puzzleLayout';
import type { CardPiece } from './PuzzlePieces';
import { markAbutting } from './timelineAbut';
import type { SeamKind } from './puzzleShapes';

type Active = PositionedSlice<DayTimelinePlacedItem>;
type System = PositionedSlice<BackgroundGridItem>;

export interface SystemCardView { slice: System; slot?: ColumnSlot; piece?: Piece }
export interface MoreView extends MoreGroup { items: Array<{ key: string; active?: DayTimelinePlacedItem; system?: BackgroundGridItem }> }

/** A shared row of small items: name over time, like a card. */
export const TALL_ROW_PX = 40;

const seamOf = (item: BackgroundGridItem): SeamKind => (item.med ? 'med' : item.emoji.includes('💧') ? 'water' : 'other');
const rectOf = (s: Active): PuzzleRect => ({ key: s.key, id: s.data.habitId ?? s.data.id, topPx: s.topPx, heightPx: s.heightPx, seam: 'other' });
const pillRect = (s: System): PuzzleRect => ({ key: s.key, id: s.data.id, topPx: s.topPx, heightPx: DOCKED_PILL_PX, system: true, seam: seamOf(s.data) });

export interface PuzzleViews {
  cardPieces: Map<string, CardPiece>;
  columnSlots: Map<string, ColumnSlot>;
  systemCards: SystemCardView[];
  more: MoreView[];
  hidden: Set<string>;
  docked: Map<string, Array<{ slice: System; relTopPx: number }>>;
  /** Cards whose title row must stay clear of a capsule. */
  reserve: Set<string>;
}

/** Turns the day's slices into puzzle pieces. `sized` has the height floor; `actives` the real minutes. */
export function buildPuzzleViews(actives: readonly Active[], sized: readonly Active[], systems: readonly System[], wallTops: readonly number[] = []): PuzzleViews {
  const cards = sized.map(rectOf);
  const alone = layoutPuzzle(cards);
  const startsWith = (c: PuzzleRect, s: System) => c.heightPx <= ROW_HOST_MAX_PX && Math.abs(c.topPx - s.topPx) <= 1.5;
  // A lone card holds the pills inside it, unless one starts with it: those two share a row.
  const eligible = new Set(cards
    .filter((c) => alone.slots.get(c.key)?.cols === 1 && c.heightPx >= 44 && !systems.some((s) => startsWith(c, s)))
    .map((c) => c.key));
  const split = splitSystemSlices([...systems], [...actives], eligible);
  const layout = layoutPuzzle([...cards, ...split.pooled.map(pillRect)]);
  markAbutting(actives.filter((s) => layout.slots.get(s.key)?.cols === 1), layout.slots);

  const cardPieces = new Map<string, CardPiece>();
  const tall = new Set<string>();
  const reserve: PuzzleViews['reserve'] = new Set();
  const topOf = new Map(cards.map((c) => [c.key, c.topPx]));
  for (const c of cards) {
    const piece = layout.pieces.get(c.key);
    if (piece && piece.kind !== 'capsule') cardPieces.set(c.key, piece);
  }
  for (const piece of layout.pieces.values()) {
    if (piece.kind === 'capsule' && piece.topPx - topOf.get(piece.hostKey)! < TITLE_ROWS_PX) reserve.add(piece.hostKey);
  }
  for (const [key, list] of split.docked) if (list.some((d) => d.relTopPx < TITLE_ROWS_PX)) reserve.add(key);

  // Two small items sharing a row get a second line for their times, when nothing starts right under them.
  const starts = [...cards.map((c) => c.topPx), ...split.pooled.map((s) => s.topPx), ...wallTops];
  const systemKeys = new Set(split.pooled.map((s) => s.key));
  for (const [key, piece] of layout.pieces) {
    if (piece.kind !== 'row' || piece.heightPx > DOCKED_PILL_PX || !systemKeys.has(key)) continue;
    const rowBottom = piece.topPx + piece.heightPx;
    if (starts.every((top) => top < rowBottom || top >= piece.topPx + TALL_ROW_PX + 2)) tall.add(key);
  }

  const activeByKey = new Map(sized.map((s) => [s.key, s.data]));
  const systemByKey = new Map(systems.map((s) => [s.key, s.data]));
  return {
    cardPieces, columnSlots: layout.slots, hidden: layout.hidden, docked: split.docked, reserve,
    systemCards: split.pooled.filter((s) => !layout.hidden.has(s.key)).map((s) => {
      const piece = layout.pieces.get(s.key);
      const topPx = piece && 'topPx' in piece ? piece.topPx : s.topPx;
      return { slice: { ...s, topPx, heightPx: piece?.kind !== 'row' ? DOCKED_PILL_PX : tall.has(s.key) ? TALL_ROW_PX : piece.heightPx }, slot: layout.slots.get(s.key), piece };
    }),
    more: layout.more.map((g) => ({ ...g, heightPx: g.keys.some((k) => tall.has(k)) ? TALL_ROW_PX : g.heightPx, items: g.keys.map((key) => ({ key, active: activeByKey.get(key), system: systemByKey.get(key) })) })),
  };
}

export function usePuzzleLayout(actives: readonly Active[], sized: readonly Active[], systems: readonly System[], clampedNow: number, walls: ReadonlyArray<{ topPx: number }>) {
  const views = useMemo(() => buildPuzzleViews(actives, sized, systems, walls.map((w) => w.topPx)), [actives, sized, systems, walls]);
  const dockedSystemsByKey = useMemo(() => {
    const map = new Map<string, DockedSystemView[]>();
    for (const [key, list] of views.docked) {
      map.set(key, list.map((d) => ({
        key: d.slice.key, item: d.slice.data, relTopPx: d.relTopPx,
        isNow: clampedNow >= d.slice.startMin && clampedNow < d.slice.endMin,
      })));
    }
    return map;
  }, [views.docked, clampedNow]);
  return { ...views, dockedSystemsByKey };
}
