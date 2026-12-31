import { assignColumns, type ColumnSlot } from './timelineColumns';
import { LAP_ROOM_PX, pickSeam, type Seam, type SeamKind } from './puzzleShapes';

export interface PuzzleRect {
  key: string;
  /** Stable id of the item, for its seam. */
  id: string;
  topPx: number;
  heightPx: number;
  /** System items are small pills that make room for the user's own cards. */
  system?: boolean;
  seam: SeamKind;
}

export type Piece =
  /** Same time: side by side, joined by a seam on the start side of every piece but the first. */
  | { kind: 'row'; topPx: number; heightPx: number; index: number; rightPct: number; widthPct: number; last: boolean; seam?: Seam }
  /** Partial overlap: each has the full width while alone. */
  | { kind: 'lap-top'; alonePx: number; split: number }
  | { kind: 'lap-bottom'; overlapPx: number; split: number }
  /** A short one inside a long one: a capsule on the end side. */
  | { kind: 'host'; insetTopPx: number }
  | { kind: 'inset'; offsetPx: number }
  /** A system pill over a card, nudged clear of any capsule there. */
  | { kind: 'capsule'; topPx: number; hostKey: string; side: 'end' | 'start'; paired?: boolean };

export interface MoreGroup { key: string; topPx: number; heightPx: number; rightPct: number; widthPct: number; seam: Seam; keys: string[] }

export interface PuzzleLayout {
  pieces: Map<string, Piece>;
  more: MoreGroup[];
  /** Cards with no neighbour, and anything too tangled for a shape: plain lanes. */
  slots: Map<string, ColumnSlot>;
  hidden: Set<string>;
}

const SAME_PX = 1.5;
/** A pill that starts with a card this short shares its row; in a taller card it sits inside. */
export const ROW_HOST_MAX_PX = 60;
const MAX_IN_ROW = 3;
const MORE_PCT = 22;
const CAPSULE_PX = 20;
/** Room the title rows of a card take; anything lower leaves them alone. */
export const TITLE_ROWS_PX = 38;
const bottom = (r: Pick<PuzzleRect, 'topPx' | 'heightPx'>) => r.topPx + r.heightPx;
const meets = (a: PuzzleRect, b: PuzzleRect) => a.topPx < bottom(b) - 0.5 && b.topPx < bottom(a) - 0.5;

function clusters(rects: readonly PuzzleRect[]): PuzzleRect[][] {
  const out: PuzzleRect[][] = [];
  let end = -Infinity;
  for (const r of [...rects].sort((a, b) => a.topPx - b.topPx || b.heightPx - a.heightPx)) {
    if (r.topPx >= end - 0.5) out.push([]);
    out[out.length - 1].push(r);
    end = Math.max(end, bottom(r));
  }
  return out;
}

export function layoutPuzzle(rects: readonly PuzzleRect[]): PuzzleLayout {
  const pieces = new Map<string, Piece>();
  const slots = new Map<string, ColumnSlot>();
  const hidden = new Set<string>();
  const more: MoreGroup[] = [];

  const row = (members: PuzzleRect[]) => {
    const topPx = Math.min(...members.filter((r) => !r.system || members.every((x) => x.system)).map((r) => r.topPx));
    const heightPx = Math.max(...members.map((r) => r.heightPx));
    const shown = members.length > MAX_IN_ROW ? members.slice(0, 2) : members;
    const widthPct = (100 - (shown.length < members.length ? MORE_PCT : 0)) / shown.length;
    let seam: Seam | undefined;
    shown.forEach((r, index) => {
      seam = index > 0 ? pickSeam(shown[index - 1], r, heightPx, seam?.shape) : undefined;
      pieces.set(r.key, { kind: 'row', topPx, heightPx, index, rightPct: index * widthPct, widthPct, last: index === members.length - 1, seam });
    });
    if (shown.length === members.length) return;
    const rest = members.slice(shown.length);
    rest.forEach((r) => hidden.add(r.key));
    more.push({
      key: `more-${shown[0].key}`, topPx, heightPx, rightPct: 100 - MORE_PCT, widthPct: MORE_PCT, keys: rest.map((r) => r.key),
      seam: pickSeam(shown[1], { id: 'more', seam: 'other' }, heightPx, seam?.shape),
    });
  };
  const lanes = (members: PuzzleRect[]) => assignColumns(members, 0).forEach((slot, key) => slots.set(key, slot));

  const own = rects.filter((r) => !r.system);
  const pills = rects.filter((r) => r.system);
  const free: PuzzleRect[] = [];
  const groups = clusters(own).map((cards) => ({ cards, pills: [] as PuzzleRect[] }));
  for (const p of pills) {
    // A pill on the border of two groups belongs to the one its own minute falls in.
    const near = groups.filter((g) => g.cards.some((c) => meets(p, c)));
    (near.find((g) => g.cards.some((c) => p.topPx >= c.topPx - 0.5 && p.topPx < bottom(c) - 0.5)) ?? near[0])?.pills.push(p) ?? free.push(p);
  }

  for (const { cards, pills: over } of groups) {
    const [a, b] = cards;
    const same = cards.every((r) => Math.abs(r.topPx - a.topPx) <= SAME_PX && Math.abs(r.heightPx - a.heightPx) <= SAME_PX);
    if (same && (cards.length > 1 || a.heightPx <= ROW_HOST_MAX_PX)) {
      // In a short shared row a pill joins as one more piece; otherwise only the pills that start with it.
      const joins = cards.length > 1 && a.heightPx <= ROW_HOST_MAX_PX ? over : over.filter((p) => Math.abs(p.topPx - a.topPx) <= SAME_PX);
      if (cards.length + joins.length > 1) {
        row([...cards, ...joins]);
        capsules(over.filter((p) => !joins.includes(p)), cards);
        continue;
      }
    }
    if (cards.length > 2) {
      lanes([...cards, ...over]);
      continue;
    }
    if (b) {
      if (bottom(b) <= bottom(a) + SAME_PX) {
        pieces.set(a.key, { kind: 'host', insetTopPx: b.topPx - a.topPx });
        pieces.set(b.key, { kind: 'inset', offsetPx: b.topPx - a.topPx });
      } else {
        const overlapPx = bottom(a) - b.topPx;
        const split = overlapPx >= LAP_ROOM_PX ? 0.56 : 0.34;
        pieces.set(a.key, { kind: 'lap-top', alonePx: b.topPx - a.topPx, split });
        pieces.set(b.key, { kind: 'lap-bottom', overlapPx, split });
      }
    } else lanes([a]);
    capsules(over, cards);
  }

  /** Pills over a card or a pair: at their own minute, kept inside the outline and clear of a capsule already there. */
  function capsules(list: PuzzleRect[], cards: PuzzleRect[]) {
    if (list.length === 0) return;
    const top = Math.min(...cards.map((c) => c.topPx)) + 2;
    const end = Math.max(...cards.map(bottom)) - CAPSULE_PX - 2;
    const inset = cards.find((c) => pieces.get(c.key)?.kind === 'inset');
    // The later card of a wide overlap writes on the end side, so capsules start below its title rows.
    const lap = cards.find((c) => { const q = pieces.get(c.key); return q?.kind === 'lap-bottom' && q.overlapPx >= LAP_ROOM_PX; });
    let last = -Infinity;
    let lastPiece: Extract<Piece, { kind: 'capsule' }> | undefined;
    for (const p of [...list].sort((x, y) => x.topPx - y.topPx)) {
      let y = Math.max(p.topPx, last + CAPSULE_PX + 2, top);
      if (inset && y < bottom(inset) + 2 && y + CAPSULE_PX > inset.topPx - 2) y = bottom(inset) + 2;
      if (lap && y + CAPSULE_PX > lap.topPx) y = Math.max(y, lap.topPx + TITLE_ROWS_PX);
      y = Math.max(top, Math.min(y, end));
      // No height left under the last one: sit beside it.
      const side = y < last + CAPSULE_PX ? 'start' : 'end';
      last = y;
      // The card whose own part of the shape holds this height on the end side.
      const host = [...cards].reverse().find((c) => pieces.get(c.key)?.kind !== 'inset' && y >= c.topPx - 1 && y < bottom(c)) ?? cards[0];
      const piece: Extract<Piece, { kind: 'capsule' }> = { kind: 'capsule', topPx: y, hostKey: host.key, side };
      if (side === 'start') {
        piece.paired = true;
        if (lastPiece) lastPiece.paired = true;
      }
      lastPiece = piece;
      pieces.set(p.key, piece);
    }
  }

  for (const group of clusters(free)) {
    if (group.length > 1) row(group.sort((x, y) => x.topPx - y.topPx));
    else slots.set(group[0].key, { col: 0, cols: 1 });
  }
  return { pieces, more, slots, hidden };
}
