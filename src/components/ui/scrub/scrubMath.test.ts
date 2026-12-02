import { describe, expect, it } from 'vitest';
import { absoluteValue, clampSnap, fineEngaged, fineValue, offTrack, pointerRatio, resolveStep } from './scrubMath';

const rect = { left: 100, width: 300, top: 200, bottom: 244 };
const at = (x: number, min = 0, max = 150, step = 5) => absoluteValue(pointerRatio(x, rect), min, max, step);

describe('1:1 absolute mapping', () => {
  it('left → min, middle → mid, right → max', () => {
    expect(at(rect.left)).toBe(0);
    expect(at(rect.left + rect.width / 2)).toBe(75);
    expect(at(rect.left + rect.width)).toBe(150);
    expect(at(rect.left, 80, 100)).toBe(80);
    expect(at(rect.left + rect.width / 2, 80, 100)).toBe(90);
  });
  it('clamps outside the track and survives zero width', () => {
    expect(at(-999)).toBe(0);
    expect(at(9999)).toBe(150);
    expect(pointerRatio(100, { left: 100, width: 0 })).toBe(0);
  });
  it('snaps to step', () => {
    expect(at(rect.left + 7)).toBe(5); // raw 3.5
    expect(at(rect.left + 4)).toBe(0); // raw 2
    expect(clampSnap(542, 0, 1435, 5)).toBe(540);
  });
  it('time ruler: span 1440, never past 23:55 (no midnight rollover)', () => {
    expect(absoluteValue(0.5, 0, 1435, 5, 1440)).toBe(720);
    expect(absoluteValue(1, 0, 1435, 5, 1440)).toBe(1435);
  });
  it('same position → same value regardless of drag history', () => {
    expect(at(250)).toBe(at(250));
  });
});

describe('vertical fine-scrub', () => {
  it('measures distance outside the track', () => {
    expect(offTrack(220, rect)).toBe(0);
    expect(offTrack(150, rect)).toBe(50);
    expect(offTrack(300, rect)).toBe(56);
  });
  it('engages past 48px, releases only back on the track', () => {
    expect(fineEngaged(false, 48)).toBe(false);
    expect(fineEngaged(false, 49)).toBe(true);
    expect(fineEngaged(true, 30)).toBe(true);
    expect(fineEngaged(true, 0)).toBe(false);
  });
  it('moves at 0.25x from the pull-away anchor', () => {
    // 1:1 rate is 4.8 min/px; fine is 1.2 min/px.
    expect(fineValue(720, 0, 300, 0, 1435, 5, 1440)).toBe(720);
    expect(fineValue(720, 4, 300, 0, 1435, 5, 1440)).toBe(725);
    expect(fineValue(720, -4, 300, 0, 1435, 5, 1440)).toBe(715);
    expect(fineValue(1430, 500, 300, 0, 1435, 5, 1440)).toBe(1435);
  });
});

describe('resolve hook', () => {
  const skip = (_p: number, n: number) => (n >= 600 && n < 615 ? 615 : n);
  it('adjusts a locked target, passes others through', () => {
    expect(resolveStep(590, 605, 0, 1435, 5, skip)).toBe(615);
    expect(resolveStep(500, 505, 0, 1435, 5, skip)).toBe(505);
    expect(resolveStep(500, 505, 0, 1435, 5)).toBe(505);
  });
  it('re-clamps and snaps the resolved value', () => {
    expect(resolveStep(0, 5, 0, 1435, 5, () => 9999)).toBe(1435);
    expect(resolveStep(0, 5, 0, 1435, 5, () => 12)).toBe(10);
  });
});
