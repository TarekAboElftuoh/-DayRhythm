import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  classifyGlassTier, isAmbientGlassEligible, pickNextAmbientTarget,
  sampleAmbientDelayMs, samplePassParams, startAmbientGlassEngine, type AmbientCandidate,
} from './useAmbientGlassLight';

let orderSeq = 0;

function matchAtom(el: MockEl, tok: string): boolean {
  if (tok === ':disabled') return el.hasAttribute('disabled');
  if (tok.startsWith('.')) return el.classList.contains(tok.slice(1));
  const m = tok.match(/^\[([^=*\]"]+)(?:(\*?=)"([^"]*)")?\]$/);
  if (!m) return false;
  const val = m[1] === 'class' ? [...el.classes].join(' ') : el.getAttribute(m[1]);
  return m[2] === '=' ? val === m[3] : m[2] === '*=' ? Boolean(val?.includes(m[3])) : val !== null;
}

function matchCompound(el: MockEl, raw: string): boolean {
  const nots: string[] = [];
  const s = raw.trim().replace(/:not\(([^)]+)\)/g, (_, inner: string) => { nots.push(inner); return ''; });
  const atoms = s.match(/(:disabled|\.[a-zA-Z0-9_-]+|\[[^\]]+\])/g) ?? [];
  return atoms.every((a) => matchAtom(el, a)) && nots.every((n) => !matchCompound(el, n));
}

class MockEl {
  readonly classes = new Set<string>();
  readonly attrs = new Map<string, string>();
  readonly styles = new Map<string, string>();
  readonly children: MockEl[] = [];
  readonly listeners = new Map<string, Set<(ev: Event) => void>>();
  readonly order = ++orderSeq;
  parentElement: MockEl | null = null;
  isConnected = true;
  classList = { contains: (c: string) => this.classes.has(c) };
  style = {
    setProperty: (k: string, v: string) => { this.styles.set(k, v); },
    removeProperty: (k: string) => { this.styles.delete(k); },
    getPropertyValue: (k: string) => this.styles.get(k) ?? '',
  };
  constructor(classes: string[] = [], attrs: Record<string, string> = {}) {
    classes.forEach((c) => this.classes.add(c));
    Object.entries(attrs).forEach(([k, v]) => this.attrs.set(k, v));
  }
  append(child: MockEl): MockEl { child.parentElement = this; this.children.push(child); return child; }
  getAttribute(k: string): string | null { return this.attrs.get(k) ?? null; }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); }
  removeAttribute(k: string): void { this.attrs.delete(k); }
  hasAttribute(k: string): boolean { return this.attrs.has(k); }
  contains(other: MockEl | null): boolean { for (let c: MockEl | null = other; c; c = c.parentElement) if (c === this) return true; return false; }
  compareDocumentPosition(other: MockEl): number { return this.order < other.order ? 4 : 2; }
  matches(sel: string): boolean {
    return sel.split(',').some((p) => {
      const pair = p.split('>').map((x) => x.trim());
      return pair.length === 2 ? matchCompound(this, pair[1]) && Boolean(this.parentElement && matchCompound(this.parentElement, pair[0])) : matchCompound(this, pair[0]);
    });
  }
  closest(sel: string): MockEl | null { for (let c: MockEl | null = this; c; c = c.parentElement) if (c.matches(sel)) return c; return null; }
  querySelectorAll(sel: string): MockEl[] {
    const out: MockEl[] = [];
    const walk = (n: MockEl) => { for (const c of n.children) { if (c.matches(sel)) out.push(c); walk(c); } };
    walk(this);
    return out;
  }
  querySelector(sel: string): MockEl | null { return this.querySelectorAll(sel)[0] ?? null; }
  addEventListener(t: string, fn: (ev: Event) => void): void { const s = this.listeners.get(t) ?? new Set(); s.add(fn); this.listeners.set(t, s); }
  removeEventListener(t: string, fn: (ev: Event) => void): void { this.listeners.get(t)?.delete(fn); }
}

const asEl = (m: MockEl): HTMLElement => m as unknown as HTMLElement;
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('useAmbientGlassLight', () => {
  it('bounds Poisson delay strictly to [2400, 6800] ms', () => {
    expect(sampleAmbientDelayMs(() => 0)).toBe(2400);
    expect(sampleAmbientDelayMs(() => 0.9599)).toBe(6800);
    expect(sampleAmbientDelayMs(() => 0.9999)).toBe(6800);
    for (let i = 0; i < 200; i++) {
      const d = sampleAmbientDelayMs(() => i / 200);
      expect(d).toBeGreaterThanOrEqual(2400);
      expect(d).toBeLessThanOrEqual(6800);
    }
  });

  it('classifies all 4 tiers, param ranges, and 85%/15% direction split', () => {
    expect(classifyGlassTier(asEl(new MockEl(['glass-elevated'])), 320)).toBe('hero');
    expect(classifyGlassTier(asEl(new MockEl(['glass-card'])), 200)).toBe('card');
    expect(classifyGlassTier(asEl(new MockEl(['glass-btn', 'glass-btn--primary'])), 180)).toBe('cta');
    expect(classifyGlassTier(asEl(new MockEl(['glass-pill'])), 180)).toBe('micro');
    expect(classifyGlassTier(asEl(new MockEl(['glass-card'])), 120)).toBe('micro');

    expect(samplePassParams('hero', 'rtl', () => 0)).toEqual({ direction: 'rtl', durationMs: 3000, tiltDeg: 16, gain: 0.989 });
    const hi = samplePassParams('cta', 'rtl', () => 0.99);
    expect(hi.direction).toBe('ltr');
    expect(hi.durationMs).toBeLessThanOrEqual(2700);
    expect(hi.tiltDeg).toBeLessThanOrEqual(30);
    expect(hi.gain).toBeCloseTo(0.92 * (0.86 + 0.99 * 0.24), 2);
    let same = 0;
    for (let i = 0; i < 100; i++) if (samplePassParams('card', 'rtl', () => i / 100).direction === 'rtl') same++;
    expect(same).toBe(85);
  });

  it('enforces anti-repeat, 11s-16s cooldown, ancestor lock, and modal isolation', () => {
    const a = new MockEl(['glass-card']), b = new MockEl(['glass-card']), child = a.append(new MockEl(['glass-btn']));
    const cands: AmbientCandidate[] = [{ el: asEl(a), tier: 'card' }, { el: asEl(b), tier: 'card' }];
    const cd = new WeakMap<HTMLElement, number>();
    expect(pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: cd, lastPickedEl: asEl(a) }, 1000, () => 0)?.el).toBe(asEl(b));
    cd.set(asEl(b), 12500);
    expect(pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: cd, lastPickedEl: asEl(a) }, 12499, () => 0)?.el).toBe(asEl(a));
    expect(pickNextAmbientTarget(cands, { active: new Set(), cooldownUntil: cd, lastPickedEl: asEl(a) }, 12500, () => 0)?.el).toBe(asEl(b));

    const family: AmbientCandidate[] = [{ el: asEl(a), tier: 'card' }, { el: asEl(child), tier: 'micro' }, { el: asEl(b), tier: 'card' }, { el: asEl(new MockEl(['glass-card'])), tier: 'card' }];
    expect(pickNextAmbientTarget(family, { active: new Set([asEl(a)]), cooldownUntil: new WeakMap(), lastPickedEl: null }, 1000, () => 0)?.el).toBe(asEl(b));

    const modal = new MockEl(['glass-elevated'], { 'aria-modal': 'true' });
    const modalBtn = modal.append(new MockEl(['glass-btn', 'glass-btn--primary']));
    expect(pickNextAmbientTarget([{ el: asEl(a), tier: 'card' }, { el: asEl(modalBtn), tier: 'cta' }], { active: new Set(), cooldownUntil: new WeakMap(), lastPickedEl: null }, 1000, () => 0)?.el).toBe(asEl(modalBtn));
  });

  it('excludes glass-bar, ghost btn, opt-out subtree, disabled, and open popover', () => {
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-elevated', 'glass-bar'])))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-btn', 'glass-btn--ghost'])))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl([], { 'data-ambient-glass': 'off' }).append(new MockEl(['glass-card']))))).toBe(false);
    const withMenu = new MockEl(['glass-card']);
    withMenu.append(new MockEl([], { role: 'menu' }));
    expect(isAmbientGlassEligible(asEl(withMenu))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-btn'], { disabled: '' })))).toBe(false);
    expect(isAmbientGlassEligible(asEl(new MockEl(['glass-card'])))).toBe(true);
  });

  it('purges on visibilitychange hidden and tears down on prefers-reduced-motion', () => {
    vi.useFakeTimers();
    const docEl = new MockEl([], { dir: 'rtl' }), body = new MockEl(), card = body.append(new MockEl(['glass-card']));
    const docLs = new Map<string, Set<() => void>>(), mqlLs = new Set<() => void>();
    let visibilityState = 'visible', reduced = false;
    let ioCb: ((entries: Array<{ target: MockEl; isIntersecting: boolean; boundingClientRect: { width: number } }>) => void) | null = null;
    vi.stubGlobal('HTMLElement', MockEl);
    vi.stubGlobal('IntersectionObserver', class {
      constructor(cb: NonNullable<typeof ioCb>) { ioCb = cb; }
      observe(el: MockEl) { ioCb?.([{ target: el, isIntersecting: true, boundingClientRect: { width: 320 } }]); }
      unobserve() {} disconnect() {}
    });
    vi.stubGlobal('MutationObserver', class { observe() {} disconnect() {} });
    vi.stubGlobal('document', {
      body, documentElement: docEl, get visibilityState() { return visibilityState; },
      addEventListener: (t: string, fn: () => void) => { const s = docLs.get(t) ?? new Set(); s.add(fn); docLs.set(t, s); },
      removeEventListener: (t: string, fn: () => void) => docLs.get(t)?.delete(fn),
    });
    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: (fn: () => void) => Number(globalThis.setTimeout(fn, 16)),
      cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
      matchMedia: () => ({ get matches() { return reduced; }, addEventListener: (_: string, f: () => void) => mqlLs.add(f), removeEventListener: (_: string, f: () => void) => mqlLs.delete(f) }),
    });

    const stop = startAmbientGlassEngine(() => 0);
    vi.advanceTimersByTime(1400);
    expect(card.getAttribute('data-ambient-sweep')).toBe('rtl');
    expect(card.style.getPropertyValue('--dr-amb-dur')).toBe('2500ms');

    visibilityState = 'hidden';
    docLs.get('visibilitychange')?.forEach((fn) => fn());
    expect(card.getAttribute('data-ambient-sweep')).toBeNull();
    expect(card.style.getPropertyValue('--dr-amb-dur')).toBe('');

    visibilityState = 'visible';
    docLs.get('visibilitychange')?.forEach((fn) => fn());
    vi.advanceTimersByTime(12500);
    expect(card.getAttribute('data-ambient-sweep')).toBe('rtl');

    reduced = true;
    mqlLs.forEach((fn) => fn());
    expect(card.getAttribute('data-ambient-sweep')).toBeNull();
    stop();

    const stopReduced = startAmbientGlassEngine(() => 0);
    vi.advanceTimersByTime(20000);
    expect(card.getAttribute('data-ambient-sweep')).toBeNull();
    stopReduced();
  });
});
