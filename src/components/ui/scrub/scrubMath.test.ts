import { describe, expect, it } from 'vitest';
import { absoluteValue, clampSnap, relativeValue } from './scrubMath';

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
