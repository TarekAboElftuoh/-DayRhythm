import { vi } from 'vitest';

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

export class MockEl {
  readonly classes = new Set<string>();
  readonly attrs = new Map<string, string>();
  readonly styles = new Map<string, string>();
  readonly children: MockEl[] = [];
  readonly listeners = new Map<string, Set<(ev: Event) => void>>();
  readonly order = ++orderSeq;
  parentElement: MockEl | null = null;
  isConnected = true;
  height = 120;
  getBoundingClientRect = () => ({ width: 320, height: this.height });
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

export const asEl = (m: MockEl): HTMLElement => m as unknown as HTMLElement;
export function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface EngineHarness { body: MockEl; triggerMutation: () => void; }
export function stubEngineEnv(body: MockEl, innerWidth?: number): EngineHarness {
  let moCb: (() => void) | null = null;
  let ioCb: ((entries: Array<{ target: MockEl; isIntersecting: boolean; boundingClientRect: { width: number } }>) => void) | null = null;
  vi.stubGlobal('HTMLElement', MockEl);
  vi.stubGlobal('IntersectionObserver', class {
    constructor(cb: NonNullable<typeof ioCb>) { ioCb = cb; }
    observe(el: MockEl) { ioCb?.([{ target: el, isIntersecting: true, boundingClientRect: { width: 320 } }]); }
    unobserve() {} disconnect() {}
  });
  vi.stubGlobal('MutationObserver', class { constructor(cb: () => void) { moCb = cb; } observe() {} disconnect() {} });
  vi.stubGlobal('document', {
    body, documentElement: new MockEl([], { dir: 'rtl' }), visibilityState: 'visible',
    addEventListener: () => {}, removeEventListener: () => {},
  });
  vi.stubGlobal('window', {
    innerWidth,
    setTimeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
    requestAnimationFrame: (fn: () => void) => Number(globalThis.setTimeout(fn, 16)),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }),
  });
  return { body, triggerMutation: () => moCb?.() };
}
