import { describe, expect, it } from 'vitest';
import {
  DIAL_REVEAL_HIDE_MS,
  DIAL_REVEAL_SHOW_MS,
  resolveCalmRevealDelay,
} from './useCalmDialReveal';

describe('resolveCalmRevealDelay', () => {
  it('commits immediately when not dragging (tap, keyboard, or drag release)', () => {
    expect(resolveCalmRevealDelay('', 'fajr:after', false)).toBe(0);
    expect(resolveCalmRevealDelay('fajr:after', '', false)).toBe(0);
    expect(resolveCalmRevealDelay('fajr:after', 'dhuhr:before', false)).toBe(0);
  });

  it('commits immediately when the anchor/conflict key has not changed', () => {
    expect(resolveCalmRevealDelay('fajr:after', 'fajr:after', true)).toBe(0);
    expect(resolveCalmRevealDelay('', '', true)).toBe(0);
  });

  it('applies calm show dwell when dragging into an anchor or conflict', () => {
    expect(resolveCalmRevealDelay('', 'fajr:after', true)).toBe(DIAL_REVEAL_SHOW_MS);
    expect(resolveCalmRevealDelay('fajr:after', 'dhuhr:after', true)).toBe(DIAL_REVEAL_SHOW_MS);
  });

  it('applies calm hide dwell when dragging off an anchor so reversals do not flicker', () => {
    expect(resolveCalmRevealDelay('fajr:after', '', true)).toBe(DIAL_REVEAL_HIDE_MS);
  });
});
