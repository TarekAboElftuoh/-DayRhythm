import { describe, expect, it } from 'vitest';
import { absoluteValue, accelerate, clampSnap, relativeValue, velocityMultiplier } from './scrubMath';

describe('scrubMath', () => {
  it('relative dx → steps', () => {
    expect(relativeValue(540, 14, 7, 5, 0, 1435)).toBe(550);
    expect(relativeValue(540, -7, 7, 5, 0, 1435)).toBe(535);
    expect(relativeValue(540, 3, 7, 5, 0, 1435)).toBe(540);
  });
  it('clamps', () => {
    expect(relativeValue(10, -700, 7, 5, 0, 1435)).toBe(0);
    expect(relativeValue(1430, 700, 7, 5, 0, 1435)).toBe(1435);
    expect(clampSnap(542, 0, 1435, 5)).toBe(540);
  });
  it('resolve hook adjusts result', () => {
    const skip = (_p: number, n: number) => (n >= 600 && n < 615 ? 615 : n);
    expect(relativeValue(590, 21, 7, 5, 0, 1435, skip)).toBe(615);
    expect(relativeValue(500, 7, 7, 5, 0, 1435, skip)).toBe(505);
  });
  it('absolute tap', () => {
    expect(absoluteValue(0.5, 1440, 0, 1435, 5)).toBe(720);
    expect(absoluteValue(1, 1440, 0, 1435, 5)).toBe(1435);
  });
});

describe('velocity scrubbing', () => {
  // Same composition ScrubTrack uses: accumulate accelerated px, then relativeValue from the drag base.
  const drag = (moves: [dx: number, dt: number][], base = 700) => {
    const acc = moves.reduce((a, [dx, dt]) => accelerate(a, dx, dt, (-base * 7) / 5, ((1435 - base) * 7) / 5), 0);
    return relativeValue(base, acc, 7, 5, 0, 1435);
  };
  it('ramps smoothly from 1x to 4.5x', () => {
    expect(velocityMultiplier(0.1)).toBe(1);
    expect(velocityMultiplier(0.25)).toBe(1);
    expect(velocityMultiplier(1.5)).toBe(4.5);
    expect(velocityMultiplier(9)).toBe(4.5);
    let prev = 1;
    for (let v = 0.25; v <= 1.5; v += 0.05) {
      expect(velocityMultiplier(v)).toBeGreaterThanOrEqual(prev);
      prev = velocityMultiplier(v);
    }
  });
  it('slow drag → exact fine step', () => {
    expect(drag([[7, 100]])).toBe(705);
    expect(drag([[7, 100], [7, 100]])).toBe(710);
  });
  it('fast drag → accelerated up to 4.5x', () => {
    expect(drag([[70, 20]])).toBe(700 + 45 * 5);
    expect(drag([[14, 16]])).toBeGreaterThan(drag([[14, 100]]));
  });
  it('physical LTR sign: +dx increases, -dx decreases', () => {
    for (const dt of [100, 10]) {
      expect(drag([[14, dt]])).toBeGreaterThan(700);
      expect(drag([[-14, dt]])).toBeLessThan(700);
    }
    expect(absoluteValue(0.75, undefined, 0, 150, 5)).toBeGreaterThan(absoluteValue(0.25, undefined, 0, 150, 5));
  });
  it('no dead travel after overshooting an end', () => {
    expect(drag([[5000, 10], [-7, 100]])).toBe(1430);
  });
  it('direct mapping covers min..max in one track width', () => {
    expect(absoluteValue(0, undefined, 80, 100, 5)).toBe(80);
    expect(absoluteValue(0.5, undefined, 80, 100, 5)).toBe(90);
    expect(absoluteValue(1, undefined, 80, 100, 5)).toBe(100);
  });
});
