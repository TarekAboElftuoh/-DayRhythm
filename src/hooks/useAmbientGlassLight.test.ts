import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AMBIENT_MIN_PASS_MS, classifyGlassTier, isAmbientGlassEligible, pickNextAmbientTarget,
  sampleAmbientDelayMs, sampleAmbientDurationMs, samplePassParams, type AmbientCandidate,
} from './useAmbientGlassLight';
import { MockEl, asEl, mulberry32 } from './ambientGlassTestDom';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('useAmbientGlassLight', () => {
  it('bounds Poisson cadence strictly to [4200, 11500] ms', () => {
    expect(sampleAmbientDelayMs(() => 0)).toBe(4200);
    expect(sampleAmbientDelayMs(() => 0.9599)).toBe(11500);
    expect(sampleAmbientDelayMs(() => 0.9999)).toBe(11500);
    for (let i = 0; i < 200; i++) {
      const d = sampleAmbientDelayMs(() => i / 200);
      expect(d).toBeGreaterThanOrEqual(4200);
      expect(d).toBeLessThanOrEqual(11500);
    }
  });

  it('classifies all 4 tiers, param ranges, and 85%/15% direction split', () => {
    expect(classifyGlassTier(asEl(new MockEl(['glass-elevated'])), 320)).toBe('hero');
    expect(classifyGlassTier(asEl(new MockEl(['glass-card'])), 200)).toBe('card');
    expect(classifyGlassTier(asEl(new MockEl(['glass-btn', 'glass-btn--primary'])), 180)).toBe('cta');
    expect(classifyGlassTier(asEl(new MockEl(['glass-pill'])), 180)).toBe('micro');
    expect(classifyGlassTier(asEl(new MockEl(['glass-card'])), 120)).toBe('micro');

    expect(samplePassParams('hero', 'rtl', () => 0)).toEqual({ direction: 'rtl', durationMs: 7730, tiltDeg: 16, gain: 0.989 });
    const hi = samplePassParams('cta', 'rtl', () => 0.99);
    expect(hi.direction).toBe('ltr');
    expect(hi.durationMs).toBe(5694);
    expect(hi.tiltDeg).toBeLessThanOrEqual(30);
    expect(hi.gain).toBeCloseTo(0.92 * (0.86 + 0.99 * 0.24), 2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (samplePassParams('card', 'rtl', () => i / 100).direction === 'rtl') same++;
    expect(same).toBe(85);
  });

  it('keeps every pass >= 4000ms, inside tier range, bimodal and right-skewed', () => {
    const ranges = { hero: [5200, 9800], card: [4600, 8600], cta: [4100, 6800], micro: [4000, 6200] } as const;
    for (const [tier, [lo, hi]] of Object.entries(ranges) as Array<[keyof typeof ranges, readonly [number, number]]>) {
      const rng = mulberry32(7), xs: number[] = [];
      for (let i = 0; i < 4000; i++) xs.push(sampleAmbientDurationMs(tier, rng));
      expect(Math.min(...xs)).toBeGreaterThanOrEqual(Math.max(lo, AMBIENT_MIN_PASS_MS));
      expect(Math.max(...xs)).toBeLessThanOrEqual(hi);
      const span = hi - lo;
      const dreamy = xs.filter((x) => x >= lo + 0.55 * span).length / xs.length;
      const belowMid = xs.filter((x) => x < lo + 0.5 * span).length / xs.length;
      expect(dreamy).toBeGreaterThan(0.3);
      expect(dreamy).toBeLessThan(0.42);
      expect(belowMid).toBeGreaterThan(0.55);
    }
  });

  it('enforces anti-repeat, cooldown, ancestor lock, and mobile single-pass cap', () => {
    const a = new MockEl(['glass-card']), b = new MockEl(['glass-card']), child = a.append(new MockEl(['glass-btn']));
    const cands: AmbientCandidate[] = [{ el: asEl(a), tier: 'card' }, { el: asEl(b), tier: 'card' }];
    const cd = new WeakMap<HTMLElement, number>();
    expect(pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: cd, lastPickedEl: asEl(a) }, 1000, () => 0)?.el).toBe(asEl(b));
    cd.set(asEl(b), 12500);
    expect(pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: cd, lastPickedEl: asEl(a) }, 12499, () => 0)?.el).toBe(asEl(a));
    expect(pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: cd, lastPickedEl: asEl(a) }, 12500, () => 0)?.el).toBe(asEl(b));

    const family: AmbientCandidate[] = [{ el: asEl(a), tier: 'card' }, { el: asEl(child), tier: 'micro' }, { el: asEl(b), tier: 'card' }, { el: asEl(new MockEl(['glass-card'])), tier: 'card' }];
    expect(pickNextAmbientTarget(family, { active: new Set([asEl(a)]), cooldownUntil: new WeakMap(), lastPickedEl: null }, 1000, () => 0)?.el).toBe(asEl(b));

    expect(pickNextAmbientTarget(family, { active: new Set([asEl(a)]), cooldownUntil: new WeakMap(), lastPickedEl: null, maxActive: 1 }, 1000, () => 0)).toBeNull();
  });

  it('excludes glass-bar, ghost btn, opt-out subtree, disabled, open popover, modal roots, overflow-visible', () => {
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-elevated', 'fixed', 'inset-0'], { 'aria-modal': 'true' })))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-elevated'], { 'data-vaul-drawer': '' })))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-elevated'], { 'aria-modal': 'true', 'data-ambient-glass': 'hero' })))).toBe(true);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-btn', 'overflow-visible'])))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-elevated', 'glass-bar'])))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-btn', 'glass-btn--ghost'])))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl([], { 'data-ambient-glass': 'off' }).append(new MockEl(['glass-card']))))).toBe(false);
    const withMenu = new MockEl(['glass-card']);
    withMenu.append(new MockEl([], { role: 'menu' }));
    expect(isAmbientGlassEligible(asEl(withMenu))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-btn'], { disabled: '' })))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-card'])))).toBe(true);
  });
});
