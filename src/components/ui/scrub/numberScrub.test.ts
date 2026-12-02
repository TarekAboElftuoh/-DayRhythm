import { describe, expect, it } from 'vitest';
import { clampSnap, relativeValue } from './scrubMath';

describe('NumberScrub clamping', () => {
  it('sleep target 240–720 step 15', () => {
    expect(clampSnap(100, 240, 720, 15)).toBe(240);
    expect(clampSnap(900, 240, 720, 15)).toBe(720);
    expect(clampSnap(487, 240, 720, 15)).toBe(480);
    expect(relativeValue(480, 20, 10, 15, 240, 720)).toBe(510);
    expect(relativeValue(240, -500, 10, 15, 240, 720)).toBe(240);
    expect(relativeValue(720, 500, 10, 15, 240, 720)).toBe(720);
  });
  it('suhoor lead 10–120 step 5', () => {
    expect(clampSnap(3, 10, 120, 5)).toBe(10);
    expect(clampSnap(200, 10, 120, 5)).toBe(120);
    expect(clampSnap(52, 10, 120, 5)).toBe(50);
    expect(relativeValue(60, -30, 10, 5, 10, 120)).toBe(45);
    expect(relativeValue(115, 100, 10, 5, 10, 120)).toBe(120);
  });
  it('half-step hours 5–10', () => {
    expect(clampSnap(7.3, 5, 10, 0.5)).toBe(7.5);
    expect(clampSnap(11, 5, 10, 0.5)).toBe(10);
  });
});
