import { describe, expect, it } from 'vitest';
import { layoutPuzzle, type PuzzleRect } from './puzzleLayout';
import { lapPath, pickSeam, SEAM_COUNT, SEAM_W, seamPath, type SeamKind } from './puzzleShapes';

const card = (key: string, topPx: number, heightPx: number): PuzzleRect => ({ key, id: key, topPx, heightPx, seam: 'other' });
const pill = (key: string, topPx: number, seam: SeamKind = 'water'): PuzzleRect => ({ key, id: key, topPx, heightPx: 20, system: true, seam });

describe('layoutPuzzle', () => {
  it('leaves a lone card and a lone pill at full width', () => {
    const { pieces, slots } = layoutPuzzle([card('a', 0, 44), pill('p', 100)]);
    expect(pieces.size).toBe(0);
    expect(slots.get('a')).toEqual({ col: 0, cols: 1 });
    expect(slots.get('p')).toEqual({ col: 0, cols: 1 });
  });

  it('splits two items at the same time into exact halves with one seam', () => {
    const { pieces } = layoutPuzzle([card('a', 0, 44), card('b', 0, 44)]);
    expect(pieces.get('a')).toMatchObject({ kind: 'row', rightPct: 0, widthPct: 50, last: false, seam: undefined });
    expect(pieces.get('b')).toMatchObject({ kind: 'row', rightPct: 50, widthPct: 50, last: true });
    expect(pieces.get('b')).toHaveProperty('seam.shape');
  });

  it('never repeats a seam between neighbours', () => {
    for (let i = 0; i < 40; i++) {
      const { pieces } = layoutPuzzle([card(`a${i}`, 0, 44), card(`b${i}`, 0, 44), card(`c${i}`, 0, 44)]);
      const [b, c] = [pieces.get(`b${i}`), pieces.get(`c${i}`)];
      expect(b?.kind === 'row' && c?.kind === 'row' && b.seam!.shape !== c.seam!.shape).toBe(true);
    }
  });

  it('shows two and a "more" piece when four or more share a time, hiding nobody silently', () => {
    const { pieces, more, hidden } = layoutPuzzle([card('a', 0, 44), card('b', 0, 44), pill('m', 0, 'med'), pill('w', 10)]);
    expect([...pieces.keys()]).toEqual(['a', 'b']);
    expect(more).toHaveLength(1);
    expect(more[0].keys).toEqual(['m', 'w']);
    expect([...hidden]).toEqual(['m', 'w']);
  });

  it('gives a pill that starts with a short card half of its row, at the card height', () => {
    const { pieces } = layoutPuzzle([card('a', 0, 44), pill('m', 0, 'med')]);
    expect(pieces.get('m')).toMatchObject({ kind: 'row', topPx: 0, heightPx: 44, rightPct: 50 });
  });

  it('puts close pills in one row at the first one', () => {
    const { pieces } = layoutPuzzle([pill('a', 100), pill('b', 118)]);
    expect(pieces.get('b')).toMatchObject({ kind: 'row', topPx: 100, heightPx: 20 });
  });

  it('laps a partial overlap and keeps the real overlap height', () => {
    const { pieces } = layoutPuzzle([card('a', 0, 60), card('b', 30, 60)]);
    expect(pieces.get('a')).toEqual({ kind: 'lap-top', alonePx: 30, split: 0.56 });
    expect(pieces.get('b')).toEqual({ kind: 'lap-bottom', overlapPx: 30, split: 0.56 });
  });

  it('keeps touching cards apart from overlapping ones', () => {
    const { pieces, slots } = layoutPuzzle([card('a', 0, 44), card('b', 44, 44)]);
    expect(pieces.size).toBe(0);
    expect(slots.size).toBe(2);
  });

  it('draws a short one inside a long one as a capsule, also when both start together', () => {
    for (const at of [0, 25]) {
      const { pieces } = layoutPuzzle([card('long', 0, 120), card('short', at, 44)]);
      expect(pieces.get('long')).toEqual({ kind: 'host', insetTopPx: at });
      expect(pieces.get('short')).toEqual({ kind: 'inset', offsetPx: at });
    }
  });

  it('falls back to lanes for a tangle of three', () => {
    const { pieces, slots } = layoutPuzzle([card('a', 0, 60), card('b', 30, 60), card('c', 70, 60)]);
    expect(pieces.size).toBe(0);
    expect(slots.size).toBe(3);
  });

  it('keeps pills over a pair inside its outline and clear of the inset', () => {
    const { pieces } = layoutPuzzle([card('long', 0, 120), card('short', 25, 44), pill('w', 30), pill('x', 118)]);
    const [w, x] = [pieces.get('w'), pieces.get('x')];
    expect(w?.kind === 'capsule' && w.topPx).toBe(71);
    expect(x?.kind === 'capsule' && x.topPx).toBeLessThanOrEqual(98);
  });

  it('puts two pills that want the same height side by side, below the title of a wide overlap', () => {
    const { pieces } = layoutPuzzle([card('a', 0, 60), card('b', 30, 60), pill('w', 40), pill('m', 60, 'med')]);
    expect(pieces.get('w')).toMatchObject({ kind: 'capsule', topPx: 68, side: 'end' });
    expect(pieces.get('m')).toMatchObject({ kind: 'capsule', topPx: 68, side: 'start' });
  });

  it('places every item exactly once', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    for (let round = 0; round < 300; round++) {
      const rects = Array.from({ length: 2 + rnd(9) }, (_, i) => (rnd(3) ? card(`c${i}`, rnd(400), 44 + rnd(80)) : pill(`p${i}`, rnd(400))));
      const { pieces, slots, hidden } = layoutPuzzle(rects);
      for (const r of rects) expect([pieces.has(r.key), slots.has(r.key), hidden.has(r.key)].filter(Boolean)).toHaveLength(1);
    }
  });
});

describe('seams', () => {
  it('stays inside its box at every height', () => {
    for (let shape = 0; shape < SEAM_COUNT; shape++) for (const flip of [false, true]) for (const h of [20, 44, 90]) {
      const d = seamPath({ shape, flip }, h);
      expect(d).not.toMatch(/NaN/);
      const start = Number(/^M([\d.]+) 0/.exec(d)![1]);
      expect(start).toBeGreaterThan(0);
      expect(start).toBeLessThan(SEAM_W);
    }
  });

  it('gives the same pair the same seam, and uses variety across pairs', () => {
    const at = (i: number) => pickSeam({ id: `habit-${i}`, seam: 'other' }, { id: `habit-${i + 1}`, seam: 'other' }, 44);
    expect(at(3)).toEqual(at(3));
    expect(new Set(Array.from({ length: 40 }, (_, i) => at(i).shape)).size).toBeGreaterThanOrEqual(3);
  });

  it('never puts a knob in a thin row', () => {
    for (let i = 0; i < 60; i++) expect(pickSeam({ id: `${i}`, seam: 'med' }, { id: `x${i}`, seam: 'med' }, 20).shape).not.toBe(5);
  });

  it('ends the lap where the first item ends', () => {
    expect(lapPath(40, 0.56)).toMatch(/ 40H100$/);
  });
});
