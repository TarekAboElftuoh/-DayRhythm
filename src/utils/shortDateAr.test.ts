import { describe, expect, it } from 'vitest';
import { formatShortDateAr } from './shortDateAr';

describe('formatShortDateAr', () => {
  it('drops the current year and keeps Latin digits', () => {
    expect(formatShortDateAr('2026-01-01', 2026)).toBe('1 يناير');
  });
  it('adds the year when it differs', () => {
    expect(formatShortDateAr('2027-01-01', 2026)).toBe('1 يناير 2027');
  });
  it('returns bad input unchanged', () => {
    expect(formatShortDateAr('nope', 2026)).toBe('nope');
  });
});
