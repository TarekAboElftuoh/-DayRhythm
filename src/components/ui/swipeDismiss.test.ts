import { describe, expect, it } from 'vitest';
import { shouldDismiss } from './swipeDismiss';

describe('shouldDismiss', () => {
  it('dismisses a long pull either way', () => {
    expect(shouldDismiss(73, 0)).toBe(true);
    expect(shouldDismiss(-73, 0)).toBe(true);
    expect(shouldDismiss(72, 0)).toBe(false);
  });

  it('accepts a flick only past the minimum travel and in the same direction', () => {
    expect(shouldDismiss(30, 600)).toBe(true);
    expect(shouldDismiss(-30, -600)).toBe(true);
    expect(shouldDismiss(30, -600)).toBe(false);
    expect(shouldDismiss(10, 900)).toBe(false);
  });
});
