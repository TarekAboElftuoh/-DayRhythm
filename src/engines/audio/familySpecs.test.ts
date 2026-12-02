import { describe, expect, it } from 'vitest';
import { FAMILY_SPECS, buildEnvelope, familyDurationMs, familyPeakSum } from './familySpecs';
import type { SoundFamily } from './soundRegistry';

const families = Object.keys(FAMILY_SPECS) as SoundFamily[];

describe('familySpecs', () => {
  it('defines 19 families', () => {
    expect(families).toHaveLength(19);
  });

  it.each(families)('%s: peaks, duration, pan within budget', (f) => {
    const spec = FAMILY_SPECS[f];
    for (const v of spec.voices) {
      expect(v.peak).toBeLessThanOrEqual(0.18);
      expect(Math.abs(v.pan ?? 0)).toBeLessThanOrEqual(0.2);
    }
    expect(familyPeakSum(f)).toBeLessThanOrEqual(0.5);
    const d = familyDurationMs(f);
    expect(d).toBeGreaterThanOrEqual(600);
    expect(d).toBeLessThanOrEqual(2400);
  });

  it('envelope starts and ends at exactly 0', () => {
    const { curve } = buildEnvelope({ attackMs: 12, decayMs: 400, shape: 'exp' });
    expect(curve[0]).toBe(0);
    expect(curve[curve.length - 1]).toBe(0);
  });
});
