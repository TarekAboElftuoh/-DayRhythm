import { describe, expect, it } from 'vitest';
import { CUP_LONG_PRESS_MS } from './useCupLongPress';

describe('cup long-press', () => {
  it('holds long enough to separate from a tap, short enough to feel immediate', () => {
    expect(CUP_LONG_PRESS_MS).toBeGreaterThanOrEqual(300);
    expect(CUP_LONG_PRESS_MS).toBeLessThanOrEqual(500);
  });
});
