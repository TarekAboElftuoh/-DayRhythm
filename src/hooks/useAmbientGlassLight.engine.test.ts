import { afterEach, describe, expect, it, vi } from 'vitest';
import { cancelAmbientPass, startAmbientGlassEngine } from './useAmbientGlassLight';
import { MockEl, asEl, stubEngineEnv } from './ambientGlassTestDom';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('ambient glass engine', () => {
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
    expect(card.style.getPropertyValue('--dr-amb-dur')).toBe('6800ms');

    visibilityState = 'hidden';
    docLs.get('visibilitychange')?.forEach((fn) => fn());
    expect(card.getAttribute('data-ambient-sweep')).toBeNull();
    expect(card.style.getPropertyValue('--dr-amb-dur')).toBe('');

    visibilityState = 'visible';
    docLs.get('visibilitychange')?.forEach((fn) => fn());
    vi.advanceTimersByTime(17000);
    expect(card.getAttribute('data-ambient-sweep')).toBeNull();
    vi.advanceTimersByTime(1500);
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

  it('pauses while a non-opted-in modal is open and resumes after it closes', () => {
    vi.useFakeTimers();
    const body = new MockEl(), card = body.append(new MockEl(['glass-card']));
    const modal = body.append(new MockEl(['fixed', 'inset-0'], { 'aria-modal': 'true' }));
    const env = stubEngineEnv(body);
    const stop = startAmbientGlassEngine(() => 0);
    vi.advanceTimersByTime(30000);
    expect(card.getAttribute('data-ambient-sweep')).toBeNull();
    modal.removeAttribute('aria-modal');
    env.triggerMutation();
    vi.advanceTimersByTime(16 + 1400);
    expect(card.getAttribute('data-ambient-sweep')).toBe('rtl');
    stop();
  });

  it('does not pause for an opted-in aria-modal surface (quick overlay card)', () => {
    vi.useFakeTimers();
    const body = new MockEl(), card = body.append(new MockEl(['glass-card']));
    body.append(new MockEl(['glass-elevated'], { 'aria-modal': 'true', 'data-ambient-glass': 'hero' }));
    stubEngineEnv(body);
    const stop = startAmbientGlassEngine(() => 0);
    vi.advanceTimersByTime(1400);
    expect(card.getAttribute('data-ambient-sweep')).toBe('rtl');
    stop();
  });

  it('cancelAmbientPass frees the single mobile slot immediately', () => {
    vi.useFakeTimers();
    const body = new MockEl(), a = body.append(new MockEl(['glass-card'])), b = body.append(new MockEl(['glass-card']));
    stubEngineEnv(body, 400);
    const stop = startAmbientGlassEngine(() => 0);
    vi.advanceTimersByTime(1400);
    expect(a.getAttribute('data-ambient-sweep')).toBe('rtl');
    cancelAmbientPass(asEl(a));
    expect(a.getAttribute('data-ambient-sweep')).toBeNull();
    expect(a.style.getPropertyValue('--dr-amb-dur')).toBe('');
    vi.advanceTimersByTime(4200);
    expect(b.getAttribute('data-ambient-sweep')).toBe('rtl');
    stop();
  });
});
