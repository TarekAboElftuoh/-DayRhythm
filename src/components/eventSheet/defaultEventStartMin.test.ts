import { describe, expect, it } from 'vitest';
import { defaultEventStartMin } from './defaultEventStartMin';

describe('defaultEventStartMin', () => {
  it('rounds current time up to the next 5-minute step during active hours', () => {
    expect(defaultEventStartMin(9 * 60 + 2, 6 * 60, 23 * 60)).toBe(9 * 60 + 5);
    expect(defaultEventStartMin(15 * 60, 6 * 60, 23 * 60)).toBe(15 * 60);
    expect(defaultEventStartMin(21 * 60 + 47, 6 * 60, 23 * 60)).toBe(21 * 60 + 50);
  });

  it('falls back to midday (12:00) when outside active hours', () => {
    expect(defaultEventStartMin(2 * 60 + 15, 6 * 60, 23 * 60)).toBe(12 * 60);
    expect(defaultEventStartMin(23 * 60 + 30, 6 * 60, 23 * 60)).toBe(12 * 60);
  });

  it('handles bedtimes past midnight cleanly', () => {
    expect(defaultEventStartMin(0 * 60 + 32, 8 * 60, 2 * 60)).toBe(0 * 60 + 35);
    expect(defaultEventStartMin(4 * 60, 8 * 60, 2 * 60)).toBe(12 * 60);
  });

  it('clamps to 23:55 (1435) at the end of the day', () => {
    expect(defaultEventStartMin(23 * 60 + 58, 8 * 60, 2 * 60)).toBe(1435);
  });

  it('falls back to midday when nowMin is omitted or non-finite', () => {
    expect(defaultEventStartMin(undefined)).toBe(12 * 60);
    expect(defaultEventStartMin(Number.NaN)).toBe(12 * 60);
  });
});
