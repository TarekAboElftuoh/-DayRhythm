import { describe, expect, it } from 'vitest';
import {
  DURATION_CHIP_PRESETS,
  DURATION_MAX_MIN,
  clampDurationWithFloor,
  stepDuration,
} from './DurationChips';

describe('DurationChips presets and floors', () => {
  it('exposes the four 30m / 1h / 1.5h / 2h presets in order', () => {
    expect(DURATION_CHIP_PRESETS).toEqual([
      { value: 30, label: '30د' },
      { value: 60, label: '1س' },
      { value: 90, label: '1.5س' },
      { value: 120, label: '2س' },
    ]);
  });

  it('allows stepping down to 5m and 0 (بدون) when floor is 0', () => {
    expect(stepDuration(10, -1, 0)).toBe(5);
    expect(stepDuration(5, -1, 0)).toBe(0);
    expect(stepDuration(0, -1, 0)).toBe(0);
    expect(clampDurationWithFloor(-15, 0)).toBe(0);
  });

  it('enforces the 5-minute floor when min is 5 while keeping 5m reachable', () => {
    expect(stepDuration(10, -1, 5)).toBe(5);
    expect(stepDuration(5, -1, 5)).toBe(5);
    expect(clampDurationWithFloor(0, 5)).toBe(5);
    expect(clampDurationWithFloor(2, 5)).toBe(5);
  });

  it('snaps to 5-minute increments and caps at DURATION_MAX_MIN', () => {
    expect(clampDurationWithFloor(13, 0)).toBe(15);
    expect(clampDurationWithFloor(12, 0)).toBe(10);
    expect(clampDurationWithFloor(600, 5)).toBe(DURATION_MAX_MIN);
    expect(stepDuration(DURATION_MAX_MIN, 1, 0)).toBe(DURATION_MAX_MIN);
  });
});
