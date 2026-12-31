import { useEffect } from 'react';

export type AmbientGlassTier = 'hero' | 'card' | 'cta' | 'micro';
export type AmbientSweepDir = 'ltr' | 'rtl';
export interface AmbientPassParams { direction: AmbientSweepDir; durationMs: number; tiltDeg: number; gain: number; }
export interface AmbientCandidate { el: HTMLElement; tier: AmbientGlassTier; }
export interface AmbientPickerState { active: ReadonlySet<HTMLElement>; cooldownUntil: WeakMap<HTMLElement, number>; lastPickedEl: HTMLElement | null; maxActive?: number; }

export const AMBIENT_GLASS_SELECTOR = [
  '.glass-card', '.glass-elevated:not(.glass-bar)',
  '[aria-modal="true"]:not(.inset-0):not(.dr-sheet-backdrop)',
  '[aria-modal="true"].inset-0 > [class*="border"]',
  '[aria-modal="true"].dr-sheet-backdrop > [class*="border"]',
  '[data-vaul-drawer]',
  '[data-ambient-glass]:not([data-ambient-glass="off"])',
].join(', ');

const EXCLUDE_SELF = '.glass-switch, .pointer-events-none, :disabled, [aria-disabled="true"], .overflow-visible, .overflow-x-visible';
const OPEN_POPOVER = '[aria-expanded="true"], [role="menu"], [role="listbox"]';
const MODAL_ROOT = '[aria-modal="true"], [data-vaul-drawer]';
const HERO_SURFACE = '[aria-modal="true"], [data-vaul-drawer], .glass-elevated';
const AMB_ANIMATIONS = new Set(['dr-amb-sweep-ltr', 'dr-amb-sweep-rtl']);
const MUTATION_ATTRS = ['class', 'aria-modal', 'data-ambient-glass', 'data-vaul-drawer'];
export const AMBIENT_RESCAN_DEBOUNCE_MS = 180;
const RESCAN_IDLE_TIMEOUT_MS = 400;
const TIER_SPEC: Record<AmbientGlassTier, { gain: number; minMs: number; maxMs: number; weight: number }> = {
  hero: { gain: 1.15, minMs: 3000, maxMs: 3800, weight: 3.0 },
  card: { gain: 1.0, minMs: 2500, maxMs: 3300, weight: 2.0 },
  cta: { gain: 0.92, minMs: 2200, maxMs: 2700, weight: 1.4 },
  micro: { gain: 0.68, minMs: 2200, maxMs: 2600, weight: 0.6 },
};
const finishers = new WeakMap<HTMLElement, () => void>();

export function sampleAmbientDelayMs(rng: () => number = Math.random): number {
  const u = Math.max(0, Math.min(rng(), 0.9599));
  return Math.round(Math.min(6800, Math.max(2400, 2400 - 1650 * Math.log(1 - u))));
}

export function classifyGlassTier(el: Element, width: number): AmbientGlassTier {
  if (el.getAttribute('data-ambient-glass') === 'hero' || el.matches(HERO_SURFACE) || Boolean(el.parentElement?.matches('[aria-modal="true"].inset-0, [aria-modal="true"].dr-sheet-backdrop'))) return 'hero';
  if (el.classList.contains('glass-btn--primary')) return 'cta';
  return width >= 140 && !el.classList.contains('glass-pill') ? 'card' : 'micro';
}

export function samplePassParams(tier: AmbientGlassTier, dir: AmbientSweepDir, rng: () => number = Math.random): AmbientPassParams {
  const spec = TIER_SPEC[tier];
  return {
    durationMs: Math.round(spec.minMs + rng() * (spec.maxMs - spec.minMs)),
    tiltDeg: Number((16 + rng() * 14).toFixed(1)),
    gain: Number((spec.gain * (0.86 + rng() * 0.24)).toFixed(3)),
    direction: rng() < 0.85 ? dir : (dir === 'rtl' ? 'ltr' : 'rtl'),
  };
}

/** Steepest tilt that keeps the light (22% to 78% of the gradient) inside the box. More cuts it with a hard vertical edge. */
export const maxTiltDeg = (w: number, h: number): number => Number(((Math.atan2(0.28 * w, h) * 180) / Math.PI).toFixed(1));

export function isAmbientGlassEligible(el: Element): boolean {
  if (!el.matches(AMBIENT_GLASS_SELECTOR) || el.matches(EXCLUDE_SELF)) return false;
  if (el.hasAttribute('data-sweep') || el.closest('[data-ambient-glass="off"]')) return false;
  return el.getAttribute('aria-expanded') !== 'true' && !el.querySelector(OPEN_POPOVER);
}

function findTopModal(candidates: readonly AmbientCandidate[]): Element | null {
  let top: Element | null = null;
  for (const { el } of candidates) {
    const modal = el.closest(MODAL_ROOT);
    if (!modal || modal === top) continue;
    if (!top || top.contains(modal) || (top.compareDocumentPosition(modal) & 4) !== 0) top = modal;
  }
  return top;
}

export function pickNextAmbientTarget(
  candidates: readonly AmbientCandidate[],
  state: AmbientPickerState,
  nowMs: number,
  rng: () => number = Math.random,
): AmbientCandidate | null {
  const topModal = findTopModal(candidates);
  const scoped = topModal ? candidates.filter((c) => topModal.contains(c.el)) : candidates;
  if (state.active.size >= Math.min(state.maxActive ?? 2, scoped.length <= 3 ? 1 : 2)) return null;

  const available = scoped.filter(({ el }) => {
    if (state.active.has(el) || (state.cooldownUntil.get(el) ?? 0) > nowMs) return false;
    for (const activeEl of state.active) if (activeEl.contains(el) || el.contains(activeEl)) return false;
    return true;
  });
  if (available.length === 0) return null;

  const pool = available.length >= 2 && state.lastPickedEl ? available.filter((c) => c.el !== state.lastPickedEl) : available;
  let total = 0;
  for (const c of pool) total += TIER_SPEC[c.tier].weight;
  let roll = rng() * total;
  for (const c of pool) {
    roll -= TIER_SPEC[c.tier].weight;
    if (roll <= 0) return c;
  }
  return pool[pool.length - 1] ?? null;
}

function clearSweepAttrs(el: HTMLElement): void {
  el.removeAttribute('data-ambient-sweep');
  el.style.removeProperty('--dr-amb-dur');
  el.style.removeProperty('--dr-amb-tilt');
  el.style.removeProperty('--dr-amb-gain');
}

/** Ends an in-flight ambient pass now and frees its engine slot (used by triggerSweep). */
export function cancelAmbientPass(el: HTMLElement): void {
  const finish = finishers.get(el);
  if (finish) finish();
  else if (el.hasAttribute('data-ambient-sweep')) clearSweepAttrs(el);
}

export function startAmbientGlassEngine(rng: () => number = Math.random): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body || typeof IntersectionObserver === 'undefined') return () => {};
  const mql = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  if (mql?.matches) return () => {};

  const visibleWidths = new Map<HTMLElement, number>(), observed = new Set<HTMLElement>();
  const active = new Map<HTMLElement, () => void>(), cooldownUntil = new WeakMap<HTMLElement, number>();
  let lastPickedEl: HTMLElement | null = null, tickTimer: number | null = null, disposed = false, rescanTimer: number | null = null, rescanRaf: number | null = null, rescanIdle: number | null = null;

  const graceMs = () => Math.round(1400 + rng() * 1000);
  const purgeAll = () => {
    if (tickTimer !== null) { window.clearTimeout(tickTimer); tickTimer = null; }
    for (const stop of [...active.values()]) stop();
    active.clear();
  };
  const scheduleTick = (delayMs: number) => {
    if (tickTimer !== null) window.clearTimeout(tickTimer);
    tickTimer = window.setTimeout(runTick, delayMs);
  };

  const io = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!(entry.target instanceof HTMLElement)) continue;
      if (entry.isIntersecting && entry.boundingClientRect.width > 0) visibleWidths.set(entry.target, entry.boundingClientRect.width);
      else visibleWidths.delete(entry.target);
    }
  }, { threshold: 0.22 });

  const rescan = () => {
    const next = new Set<HTMLElement>();
    for (const node of document.body.querySelectorAll(AMBIENT_GLASS_SELECTOR)) if (node instanceof HTMLElement) next.add(node);
    for (const el of observed) if (!next.has(el)) { io.unobserve(el); observed.delete(el); visibleWidths.delete(el); }
    for (const el of next) if (!observed.has(el)) { observed.add(el); io.observe(el); }
  };
  const cancelPendingRescan = () => {
    if (rescanTimer !== null) { window.clearTimeout(rescanTimer); rescanTimer = null; }
    if (rescanIdle !== null) { window.cancelIdleCallback?.(rescanIdle); rescanIdle = null; }
    if (rescanRaf !== null) { window.cancelAnimationFrame(rescanRaf); rescanRaf = null; }
  };
  const scheduleRescan = () => {
    if (disposed) return;
    cancelPendingRescan();
    rescanTimer = window.setTimeout(() => {
      rescanTimer = null;
      if (disposed) return;
      if (typeof window.requestIdleCallback === 'function') {
        rescanIdle = window.requestIdleCallback(() => { rescanIdle = null; if (!disposed) rescan(); }, { timeout: RESCAN_IDLE_TIMEOUT_MS });
      } else {
        rescanRaf = window.requestAnimationFrame(() => { rescanRaf = null; if (!disposed) rescan(); });
      }
    }, AMBIENT_RESCAN_DEBOUNCE_MS);
  };
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(scheduleRescan) : null;
  mo?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: MUTATION_ATTRS });

  const runTick = () => {
    tickTimer = null;
    if (disposed || document.visibilityState === 'hidden') return;
    if (mql?.matches) { teardown(); return; }
    if (document.documentElement.classList.contains('theme-sweeping')) { scheduleTick(sampleAmbientDelayMs(rng)); return; }

    const candidates: AmbientCandidate[] = [];
    for (const [el, width] of visibleWidths) {
      if (!el.isConnected) { visibleWidths.delete(el); observed.delete(el); continue; }
      if (isAmbientGlassEligible(el)) candidates.push({ el, tier: classifyGlassTier(el, width) });
    }
    const now = Date.now();
    const maxActive = typeof window.innerWidth === 'number' && window.innerWidth < 768 ? 1 : 2;
    const picked = pickNextAmbientTarget(candidates, { active: new Set(active.keys()), cooldownUntil, lastPickedEl, maxActive }, now, rng);
    if (picked) {
      const docDir: AmbientSweepDir = document.documentElement.getAttribute('dir') === 'rtl' ? 'rtl' : 'ltr';
      const params = samplePassParams(picked.tier, docDir, rng);
      const { el } = picked, { width, height } = el.getBoundingClientRect(); // now, not at the last scroll: a tab may have resized it
      el.style.setProperty('--dr-amb-dur', `${params.durationMs}ms`);
      el.style.setProperty('--dr-amb-tilt', `${Math.min(params.tiltDeg, maxTiltDeg(width, height))}deg`);
      el.style.setProperty('--dr-amb-gain', String(params.gain));
      el.setAttribute('data-ambient-sweep', params.direction);
      lastPickedEl = el;
      cooldownUntil.set(el, now + Math.round(11000 + rng() * 5000));

      let fallbackId: number | null = null;
      const finish = () => {
        if (fallbackId !== null) { window.clearTimeout(fallbackId); fallbackId = null; }
        for (const type of ['animationend', 'animationcancel']) el.removeEventListener(type, onEnd);
        active.delete(el);
        finishers.delete(el);
        clearSweepAttrs(el);
      };
      const onEnd = (ev: Event) => {
        if (ev.target === el && 'animationName' in ev && AMB_ANIMATIONS.has(String(ev.animationName))) finish();
      };
      for (const type of ['animationend', 'animationcancel']) el.addEventListener(type, onEnd);
      fallbackId = window.setTimeout(finish, params.durationMs + 120);
      active.set(el, finish);
      finishers.set(el, finish);
    }
    scheduleTick(sampleAmbientDelayMs(rng));
  };

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') purgeAll();
    else if (!disposed && !mql?.matches) scheduleTick(graceMs());
  };
  const onMotion = () => { if (mql?.matches) teardown(); };
  const teardown = () => {
    if (disposed) return;
    disposed = true;
    purgeAll();
    cancelPendingRescan();
    io.disconnect(); mo?.disconnect();
    observed.clear(); visibleWidths.clear();
    document.removeEventListener('visibilitychange', onVisibility);
    mql?.removeEventListener?.('change', onMotion);
  };

  rescan();
  document.addEventListener('visibilitychange', onVisibility);
  mql?.addEventListener?.('change', onMotion);
  if (document.visibilityState !== 'hidden') scheduleTick(graceMs());
  return teardown;
}

export function useAmbientGlassLight(enabled = true): void {
  useEffect(() => (enabled ? startAmbientGlassEngine() : undefined), [enabled]);
}
