/** Curves of the schedule puzzle. Pure strings: a seam is drawn in its own fixed box, so it never stretches. */
export const SEAM_W = 20;
export type SeamKind = 'water' | 'med' | 'other';
export interface Seam { shape: number; flip: boolean }

type Draw = (h: number, s: 1 | -1) => string;
const X = SEAM_W / 2;

/** Eight seams, each centred on the box, so the two sides stay equal. `s` mirrors one. */
const SEAMS: readonly Draw[] = [
  (h, s) => `M${X} 0q${-7 * s} ${h / 8} 0 ${h / 4}t0 ${h / 4}t0 ${h / 4}t0 ${h / 4}`,
  (h, s) => `M${X} 0q${-13 * s} ${h / 4} 0 ${h / 2}t0 ${h / 2}`,
  (h, s) => {
    const [a, b] = [X + 4.5 * s, X - 4.5 * s];
    return `M${a} 0C${a} ${h * 0.1} ${b} ${h * 0.1} ${b} ${h * 0.35}V${h * 0.65}C${b} ${h * 0.9} ${a} ${h * 0.9} ${a} ${h}`;
  },
  (h, s) => `M${X + 6.5 * s} 0C${X + 6.5 * s} ${h * 0.55} ${X - 6.5 * s} ${h * 0.45} ${X - 6.5 * s} ${h}`,
  (h, s) => `M${X + 4 * s} 0Q${X - 12 * s} ${h / 2} ${X + 4 * s} ${h}`,
  (h, s) => {
    const m = h / 2;
    const [edge, neck, knob] = [X + 2 * s, X + s, X - s];
    return `M${edge} 0V${m - 9}C${edge} ${m - 4.5} ${neck} ${m - 4} ${knob} ${m - 4}A5.2 5.2 0 1 ${s > 0 ? 0 : 1} ${knob} ${m + 4}C${neck} ${m + 4} ${edge} ${m + 4.5} ${edge} ${m + 9}V${h}`;
  },
  (h, s) => `M${X + 7 * s} 0C${X + 3 * s} ${h * 0.25} ${X - 3 * s} ${h * 0.75} ${X - 7 * s} ${h}`,
  (h, s) => `M${X} 0q${-15 * s} ${h * 0.3} 0 ${h * 0.6}q${8 * s} ${h * 0.2} 0 ${h * 0.4}`,
];
export const SEAM_COUNT = SEAMS.length;
const KNOB_SHAPE = 5;
const KNOB_MIN_H = 26;
const POOL: Record<SeamKind, readonly number[]> = { water: [0, 1, 7], med: [2, KNOB_SHAPE, 4], other: [3, 6, 4, KNOB_SHAPE] };

const hash = (text: string): number => {
  let n = 2166136261;
  for (const c of text) n = Math.imul(n ^ c.codePointAt(0)!, 16777619);
  n = Math.imul(n ^ (n >>> 13), 1540483477);
  return (n ^ (n >>> 15)) >>> 0;
};

/** Looks random, never changes: the shape comes from the two ids, so a pair keeps its seam every day. */
export function pickSeam(a: { id: string; seam: SeamKind }, b: { id: string; seam: SeamKind }, heightPx: number, not?: number): Seam {
  const kind = a.seam === 'water' || b.seam === 'water' ? 'water' : a.seam === 'med' || b.seam === 'med' ? 'med' : 'other';
  const pool = POOL[kind].filter((shape) => shape !== not && (shape !== KNOB_SHAPE || heightPx >= KNOB_MIN_H));
  return { shape: pool[hash(`${a.id}|${b.id}`) % pool.length], flip: hash(`${b.id}|${a.id}`) % 2 === 1 };
}

/** The seam line, top to bottom, in a SEAM_W x h box. */
export const seamPath = ({ shape, flip }: Seam, h: number): string => SEAMS[shape](h, flip ? -1 : 1);

/** From this overlap on, the later item has room to start its words beside the earlier one. */
export const LAP_ROOM_PX = 22;

/**
 * Line between two items that overlap for part of their time, in a 100-wide box that stretches with the card:
 * the later item starts at y 0 on the left, and the earlier one ends at `overlap` on the right.
 */
export const lapPath = (overlap: number, split: number): string => {
  const w = overlap >= LAP_ROOM_PX ? 9 : 13;
  const x = split * 100;
  return `M0 0H${x - w}C${x + w * 0.2} 0 ${x - w * 0.2} ${overlap} ${x + w} ${overlap}H100`;
};

/** The knob that joins two items that touch; 24 x 12, open at the bottom. */
export const KNOB_W = 24;
export const KNOB_H = 12;
export const KNOB_PATH = 'M3 12C7.5 12 8 11 8 9A5.2 5.2 0 1 1 16 9C16 11 16.5 12 21 12';
