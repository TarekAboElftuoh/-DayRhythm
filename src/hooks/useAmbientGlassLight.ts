import { useEffect } from 'react';

export type AmbientGlassTier = 'hero' | 'card' | 'cta' | 'micro';
export type AmbientSweepDir = 'ltr' | 'rtl';
export interface AmbientPassParams { direction: AmbientSweepDir; durationMs: number; tiltDeg: number; gain: number; }
export interface AmbientCandidate { el: HTMLElement; tier: AmbientGlassTier; }
export interface AmbientPickerState { active: ReadonlySet<HTMLElement>; cooldownUntil: WeakMap<HTMLElement, number>; lastPickedEl: HTMLElement | null; maxActive?: number; }

/** Modal/sheet containers are never hosts; `data-ambient-glass` opts a surface in (e.g. the quick overlay card). */
export const AMBIENT_GLASS_SELECTOR = [
  '.glass-card', '.glass-elevated:not(.glass-bar)', '.glass-btn:not(.glass-btn--ghost)', '.glass-pill:not(.glass-pill-active)',
  '[data-ambient-glass]:not([data-ambient-glass="off"])',
].join(', ');

export const AMBIENT_MIN_PASS_MS = 4000;
const EXCLUDE_SELF = '.glass-switch, .pointer-events-none, :disabled, [aria-disabled="true"], .overflow-visible, .overflow-x-visible, [aria-modal="true"]:not([data-ambient-glass]), [data-vaul-drawer]';
const OPEN_POPOVER = '[aria-expanded="true"], [role="menu"], [role="listbox"]';
/** Any open non-opted-in modal/drawer pauses the engine (QuickOverlayRoot's permanent card opts in). */
const MODAL_OPEN = '[aria-modal="true"]:not([data-ambient-glass]), [data-vaul-drawer]';
const HERO_SURFACE = '[aria-modal="true"], [data-vaul-drawer], .glass-elevated';
const AMB_ANIMATIONS = new Set(['dr-amb-sweep-ltr', 'dr-amb-sweep-rtl']);
const MUTATION_ATTRS = ['class', 'disabled', 'aria-disabled', 'aria-expanded', 'aria-modal', 'data-ambient-glass', 'data-vaul-drawer'];
const TIER_SPEC: Record<AmbientGlassTier, { gain: number; minMs: number; maxMs: number; weight: number }> = {
  hero: { gain: 1.15, minMs: 5200, maxMs: 9800, weight: 3.0 },
  card: { gain: 1.0, minMs: 4600, maxMs: 8600, weight: 2.0 },
  cta: { gain: 0.92, minMs: 4100, maxMs: 6800, weight: 1.4 },
  micro: { gain: 0.68, minMs: 4000, maxMs: 6200, weight: 0.35 },
};
const finishers = new WeakMap<HTMLElement, () => void>();

export function sampleAmbientDelayMs(rng: () => number = Math.random): number {
  const u = Math.max(0, Math.min(rng(), 0.9599));
  return Math.round(Math.min(11500, Math.max(4200, 4200 - 2270 * Math.log(1 - u))));
}

/** Bimodal: 68% moderate glide (right-skewed, lower 60% of span), 32% dreamy drift (upper 45%). */
export function sampleAmbientDurationMs(tier: AmbientGlassTier, rng: () => number = Math.random): number {
  const { minMs, maxMs } = TIER_SPEC[tier];
  const dreamy = rng() < 0.32;
  const u = rng();
  const t = dreamy ? 0.55 + 0.45 * Math.sqrt(u) : 0.6 * u ** 1.6;
  return Math.max(AMBIENT_MIN_PASS_MS, Math.round(minMs + t * (maxMs - minMs)));
}

export function classifyGlassTier(el: Element, width: number): AmbientGlassTier {
  if (el.getAttribute('data-ambient-glass') === 'hero' || el.matches(HERO_SURFACE)) return 'hero';
  if (el.classList.contains('glass-btn--primary')) return 'cta';
  return !el.matches('.glass-btn, .glass-pill') && width >= 140 ? 'card' : 'micro';
}

export function samplePassParams(tier: AmbientGlassTier, dir: AmbientSweepDir, rng: () => number = Math.random): AmbientPassParams {
  const spec = TIER_SPEC[tier];
  return {
    durationMs: sampleAmbientDurationMs(tier, rng),
    tiltDeg: Number((16 + rng() * 14).toFixed(1)),
    gain: Number((spec.gain * (0.86 + rng() * 0.24)).toFixed(3)),
    direction: rng() < 0.85 ? dir : (dir === 'rtl' ? 'ltr' : 'rtl'),
  };
}

export function isAmbientGlassEligible(el: Element): boolean {
  if (!el.matches(AMBIENT_GLASS_SELECTOR) || el.matches(EXCLUDE_SELF)) return false;
  if (el.hasAttribute('data-sweep') || el.closest('[data-ambient-glass="off"]')) return false;
  return el.getAttribute('aria-expanded') !== 'true' && !el.querySelector(OPEN_POPOVER);
}

export function pickNextAmbientTarget(
  candidates: readonly AmbientCandidate[],
  state: AmbientPickerState,
  nowMs: number,
  rng: () => number = Math.random,
): AmbientCandidate | null {
  if (state.active.size >= Math.min(state.maxActive ?? 2, candidates.length <= 3 ? 1 : 2)) return null;

  const available = candidates.filter(({ el }) => {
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
  let lastPickedEl: HTMLElement | null = null, tickTimer: number | null = null, rescanRaf: number | null = null, disposed = false, paused = false;

  const graceMs = () => Math.round(1400 + rng() * 1000);
  const modalOpen = () => Boolean(document.body.querySelector(MODAL_OPEN));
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
    if (paused && !modalOpen()) { paused = false; if (document.visibilityState !== 'hidden') scheduleTick(graceMs()); }
  };
  const scheduleRescan = () => {
    if (rescanRaf !== null || disposed) return;
    rescanRaf = window.requestAnimationFrame(() => { rescanRaf = null; if (!disposed) rescan(); });
  };
  const mo = typeof MutationObserver !== 'undefined' ? new MutationObserver(scheduleRescan) : null;
  mo?.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: MUTATION_ATTRS });

  const runTick = () => {
    tickTimer = null;
    if (disposed || document.visibilityState === 'hidden') return;
    if (mql?.matches) { teardown(); return; }
    // Paused, not purged: in-flight passes finish on their own; no DOM writes during modal entrance.
    if (modalOpen()) { paused = true; return; }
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
      const { el } = picked;
      el.style.setProperty('--dr-amb-dur', `${params.durationMs}ms`);
      el.style.setProperty('--dr-amb-tilt', `${params.tiltDeg}deg`);
      el.style.setProperty('--dr-amb-gain', String(params.gain));
      el.setAttribute('data-ambient-sweep', params.direction);
      lastPickedEl = el;
      cooldownUntil.set(el, now + Math.round(18000 + rng() * 10000));

      let fallbackId: number | null = null;
      const finish = () => {
        if (fallbackId !== null) { window.clearTimeout(fallbackId); fallbackId = null; }
        el.removeEventListener('animationend', onEnd);
        active.delete(el);
        finishers.delete(el);
        clearSweepAttrs(el);
      };
      const onEnd = (ev: Event) => {
        const name = 'animationName' in ev && typeof ev.animationName === 'string' ? ev.animationName : '';
        if (ev.target === el && AMB_ANIMATIONS.has(name)) finish();
      };
      el.addEventListener('animationend', onEnd);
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
    if (rescanRaf !== null) { window.cancelAnimationFrame(rescanRaf); rescanRaf = null; }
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
