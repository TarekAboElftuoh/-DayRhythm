import { expect, it } from 'vitest';
import { clampCascadeShift } from './cascadeShift';

it.each([
  [undefined, 15],
  [NaN, 15],
  [Infinity, 15],
  [3, 5],
  [37, 35],
  [38, 40],
  [500, 120],
])('normalizes a shift of %s to %i minutes', (input, expected) => {
  expect(clampCascadeShift(input)).toBe(expected);
});
