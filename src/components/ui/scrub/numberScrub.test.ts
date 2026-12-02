import { describe, expect, it } from 'vitest';
import { clampSnap, parseTyped, stepBy } from './scrubMath';

describe('NumberScrub stepper', () => {
  it('sleep target 240–720 step 15', () => {
    expect(stepBy(480, 1, 240, 720, 15)).toBe(495);
    expect(stepBy(240, -1, 240, 720, 15)).toBe(240);
    expect(stepBy(720, 1, 240, 720, 15)).toBe(720);
  });
  it('suhoor lead 10–120 step 5', () => {
    expect(stepBy(60, -1, 10, 120, 5)).toBe(55);
    expect(clampSnap(3, 10, 120, 5)).toBe(10);
    expect(clampSnap(200, 10, 120, 5)).toBe(120);
  });
  it('typed value is snapped and clamped', () => {
    expect(parseTyped('52', 10, 120, 5)).toBe(50);
    expect(parseTyped('999', 240, 720, 15)).toBe(720);
    expect(parseTyped('1', 40, 200, 0.5)).toBe(40);
    expect(parseTyped('7.3', 5, 10, 0.5)).toBe(7.5);
  });
  it('accepts Arabic digits and separators', () => {
    expect(parseTyped('٧٫٥', 5, 10, 0.5)).toBe(7.5);
    expect(parseTyped('۴۵', 10, 120, 5)).toBe(45);
    expect(parseTyped('7,5', 5, 10, 0.5)).toBe(7.5);
  });
  it('rejects empty or non-numeric input', () => {
    expect(parseTyped('', 0, 30, 1)).toBeNull();
    expect(parseTyped('  ', 0, 30, 1)).toBeNull();
    expect(parseTyped('abc', 0, 30, 1)).toBeNull();
  });
});
