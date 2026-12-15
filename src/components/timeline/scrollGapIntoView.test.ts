import { describe, expect, it } from 'vitest';
import { computeGapScrollDelta } from './scrollGapIntoView';

describe('computeGapScrollDelta', () => {
  it('centers a short gap in the clear band', () => {
    // clear band 132..914 (782px); 200px gap centers at top 423.
    expect(computeGapScrollDelta(800, 200, 926, 120)).toBe(800 - 423);
  });
  it('top-aligns a gap taller than the clear band', () => {
    expect(computeGapScrollDelta(500, 2000, 926, 120)).toBe(500 - 132);
  });
});
