import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  classifyGlassTier, isAmbientGlassEligible, maxTiltDeg, pickNextAmbientTarget,
  sampleAmbientDelayMs, samplePassParams, type AmbientCandidate,
} from './useAmbientGlassLight';
import { MockEl, asEl } from './ambientGlassTestDom';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('useAmbientGlassLight', () => {
  it('bounds Poisson cadence strictly to [2400, 6800] ms', () => {
    expect(sampleAmbientDelayMs(() => 0)).toBe(2400);
    expect(sampleAmbientDelayMs(() => 0.9599)).toBe(6800);
    expect(sampleAmbientDelayMs(() => 0.9999)).toBe(6800);
    for (let i = 0; i < 200; i++) {
      const d = sampleAmbientDelayMs(() => i / 200);
      expect(d).toBeGreaterThanOrEqual(2400);
      expect(d).toBeLessThanOrEqual(6800);
    }
  });

  it('caps the tilt so the light never reaches the side edges of its box', () => {
    for (const [w, h] of [[305, 120], [305, 647], [305, 1600], [900, 300]]) {
      const tan = Math.tan((maxTiltDeg(w, h) * Math.PI) / 180);
      // Half the light band (28% of the gradient line) plus how far the tilt carries it at the top edge.
      expect(0.28 * (w + h * tan) + (h / 2) * tan).toBeLessThanOrEqual(w / 2 + 1);
    }
    expect(maxTiltDeg(900, 300)).toBeGreaterThan(30);
  });

  it('classifies all 4 tiers, param ranges, and 85%/15% direction split', () => {
    const backdrop = new MockEl(['fixed', 'inset-0'], { 'aria-modal': 'true' });
    const modalPanel = backdrop.append(new MockEl(['border', 'rounded-2xl']));
    expect(classifyGlassTier(asEl(modalPanel), 320)).toBe('hero');
    expect(classifyGlassTier(asEl(new MockEl(['glass-elevated'])), 320)).toBe('hero');
    expect(classifyGlassTier(asEl(new MockEl(['glass-card'])), 200)).toBe('card');
    expect(classifyGlassTier(asEl(new MockEl(['glass-btn', 'glass-btn--primary'])), 180)).toBe('cta');
    expect(classifyGlassTier(asEl(new MockEl(['glass-pill'])), 180)).toBe('micro');
    expect(classifyGlassTier(asEl(new MockEl(['glass-card'])), 120)).toBe('micro');

    expect(samplePassParams('hero', 'rtl', () => 0)).toEqual({ direction: 'rtl', durationMs: 3000, tiltDeg: 16, gain: 0.989 });
    expect(samplePassParams('hero', 'rtl', () => 1).durationMs).toBe(3800);
    const hi = samplePassParams('cta', 'rtl', () => 0.99);
    expect(hi.direction).toBe('ltr');
    expect(hi.durationMs).toBe(2695);
    expect(hi.tiltDeg).toBeLessThanOrEqual(30);
    expect(hi.gain).toBeCloseTo(0.92 * (0.86 + 0.99 * 0.24), 2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (samplePassParams('card', 'rtl', () => i / 100).direction === 'rtl') same++;
    expect(same).toBe(85);
  });

  it('scopes ambient picks to the top open modal when present', () => {
    const bgCard = new MockEl(['glass-card']);
    const modal = new MockEl(['fixed', 'inset-0'], { 'aria-modal': 'true' });
    const panel = modal.append(new MockEl(['border']));
    const cands: AmbientCandidate[] = [{ el: asEl(bgCard), tier: 'card' }, { el: asEl(panel), tier: 'hero' }];
    const picked = pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: new WeakMap(), lastPickedEl: null }, 1000, () => 0);
    expect(picked?.el).toBe(asEl(panel));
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

  it('includes modal/sheet panels and excludes glass-bar, ghost btn, opt-out subtree, disabled, open popover, overflow-visible', () => {
    const backdrop = new MockEl(['fixed', 'inset-0'], { 'aria-modal': 'true' });
    const panel = backdrop.append(new MockEl(['border', 'rounded-2xl']));
    expect(isAmbientGlassEligible(asEl(backdrop))).toBe(false);
    expect(isAmbientGlassEligible(asEl(panel))).toBe(true);
    expect(isAmbientGlassEligible(asEl(new MockEl([], { 'aria-modal': 'true' })))).toBe(true);
    expect(isAmbientGlassEligible(asEl(new MockEl([], { 'data-vaul-drawer': '' })))).toBe(true);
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
