import type { CSSProperties } from 'react';
import { TITLE_ROWS_PX, type Piece } from './puzzleLayout';
import { KNOB_H, KNOB_PATH, KNOB_W, LAP_ROOM_PX, lapPath, SEAM_W, seamPath, type Seam } from './puzzleShapes';

const HALF = SEAM_W / 2;

export type CardPiece = Exclude<Piece, { kind: 'capsule' }>;
type RowBox = Pick<Extract<Piece, { kind: 'row' }>, 'rightPct' | 'widthPct' | 'last' | 'index'>;

/** A piece reaches half a seam under its neighbour, which paints over it: no gap can open between them. */
export function rowBox({ rightPct, widthPct, last, index }: RowBox): CSSProperties {
  return {
    right: `calc(4px + (100% - 8px) * ${rightPct / 100})`,
    width: `calc((100% - 8px) * ${widthPct / 100} + ${last ? 0 : HALF}px)`,
    zIndex: 30 + index,
    ...(index > 0 ? { borderRightWidth: 0, borderTopRightRadius: 0, borderBottomRightRadius: 0 } : {}),
    ...(last ? {} : { borderLeftWidth: 0, borderTopLeftRadius: 0, borderBottomLeftRadius: 0 }),
  };
}

/** Clear of the seams on both sides. */
export const rowPadding = ({ index, last }: RowBox): CSSProperties => ({
  ...(index > 0 ? { paddingInlineStart: `${HALF + 4}px` } : {}),
  ...(last ? {} : { paddingInlineEnd: `${SEAM_W}px` }),
});

const FULL = { right: '4px', width: 'calc(100% - 8px)' };

/** Where a card sits and which of its own edges it still draws. */
export function pieceBox(piece: CardPiece): CSSProperties {
  switch (piece.kind) {
    case 'row': return rowBox(piece);
    case 'lap-top': return { ...FULL, borderBottomWidth: 0, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 };
    case 'lap-bottom': return { ...FULL, zIndex: 31, borderWidth: 0, backgroundColor: 'transparent' };
    case 'inset': return { right: '50%', width: 'calc(50% - 10px)', zIndex: 32, borderRadius: '22px' };
    default: return FULL;
  }
}

/** Keeps the words of a card inside its own part of the shape. */
export function piecePadding(piece: CardPiece): CSSProperties {
  switch (piece.kind) {
    case 'row': return rowPadding(piece);
    case 'lap-top': return piece.alonePx < TITLE_ROWS_PX ? { paddingInlineEnd: `calc(${piece.split * 100}% + 8px)` } : {};
    case 'lap-bottom': return piece.overlapPx >= LAP_ROOM_PX
      ? { paddingInlineStart: `calc(${(1 - piece.split) * 100}% + 14px)` }
      : { paddingTop: `${piece.overlapPx + 2}px` };
    case 'host': return piece.insetTopPx < TITLE_ROWS_PX ? { paddingInlineEnd: '50%' } : {};
    case 'inset': return { paddingInline: '14px' };
  }
}

/** The curve on the start edge of a piece, filled with the piece's own colour. */
export function SeamEdge({ seam, heightPx }: { seam: Seam; heightPx: number }) {
  const h = Math.max(1, heightPx - 2);
  const d = seamPath(seam, h);
  return (
    <svg aria-hidden="true" className="dr-seam top-0" style={{ right: `-${HALF}px` }} width={SEAM_W} height={h} viewBox={`0 0 ${SEAM_W} ${h}`}>
      <path className="dr-seam__fill" d={`${d}H0V0Z`} />
      <path className="dr-seam__line" d={d} />
    </svg>
  );
}

/** Body of the later card of an overlap, and the two places where it can be pressed: never over the earlier card's part. */
export function LapBody({ piece, heightPx }: { piece: Extract<Piece, { kind: 'lap-bottom' }>; heightPx: number }) {
  const d = lapPath(piece.overlapPx, piece.split);
  return (
    <>
      <span aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-b-xl border border-t-0 border-[var(--piece-line)]">
        <svg className="dr-seam inset-0 h-full w-full" viewBox={`0 0 100 ${heightPx}`} preserveAspectRatio="none">
          <path className="dr-seam__fill" d={`${d}V${heightPx}H0Z`} />
          <path className="dr-seam__line" d={d} />
        </svg>
      </span>
      <span aria-hidden="true" className="pointer-events-auto absolute left-0 top-0" style={{ width: `${piece.split * 100}%`, height: `${piece.overlapPx}px` }} />
      <span aria-hidden="true" className="pointer-events-auto absolute inset-x-0 bottom-0" style={{ top: `${piece.overlapPx}px` }} />
    </>
  );
}

/** Joins a card to the one it touches above. */
export function TouchKnob() {
  return (
    <svg aria-hidden="true" className="dr-seam left-1/2 -translate-x-1/2" style={{ top: `-${KNOB_H}px` }} width={KNOB_W} height={KNOB_H + 1} viewBox={`0 0 ${KNOB_W} ${KNOB_H + 1}`}>
      <path className="dr-seam__fill" d={`${KNOB_PATH}V13H3Z`} />
      <path className="dr-seam__line" d={KNOB_PATH} />
    </svg>
  );
}

/** From a long card's bar to the capsule inside it, at the capsule's own height. */
export const InsetTick = () => (
  <span aria-hidden="true" className="pointer-events-none absolute left-full top-1/2 flex w-[calc(100%+4px)] -translate-y-1/2 items-center">
    <span className="size-2 shrink-0 rounded-full bg-[var(--dr-aqua)]" />
    <span className="flex-1 border-t border-dotted border-[var(--dr-aqua)]" />
  </span>
);
