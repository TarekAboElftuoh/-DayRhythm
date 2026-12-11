import { afterEach, describe, expect, it, vi } from 'vitest';
import { cancelSweep, clearSweepOnEnd, triggerSweep } from './useSweep';
import { MockEl, asEl } from './ambientGlassTestDom';

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function stubWindow(reduced = false) {
  const cancel = vi.fn((id: number) => globalThis.clearTimeout(id));
  vi.stubGlobal('window', {
    requestAnimationFrame: (fn: () => void) => Number(globalThis.setTimeout(fn, 16)),
    cancelAnimationFrame: cancel,
    matchMedia: () => ({ matches: reduced }),
  });
  return cancel;
}

function sweepHost(): MockEl {
  const el = new MockEl(['glass-btn']);
  Object.defineProperty(el, 'offsetWidth', { get() { throw new Error('forced reflow'); } });
  return el;
}

describe('useSweep', () => {
  it('arms synchronously, runs after two frames, never forces reflow', () => {
    vi.useFakeTimers();
    stubWindow();
    const el = sweepHost();
    triggerSweep(asEl(el));
    expect(el.getAttribute('data-sweep')).toBe('armed');
    vi.advanceTimersByTime(16);
    expect(el.getAttribute('data-sweep')).toBe('armed');
    vi.advanceTimersByTime(16);
    expect(el.getAttribute('data-sweep')).toBe('run');
  });

  it('strips an in-flight ambient pass before sweeping', () => {
    vi.useFakeTimers();
    stubWindow();
    const el = sweepHost();
    el.setAttribute('data-ambient-sweep', 'rtl');
    el.style.setProperty('--dr-amb-dur', '2500ms');
    triggerSweep(asEl(el));
    expect(el.getAttribute('data-ambient-sweep')).toBeNull();
    expect(el.style.getPropertyValue('--dr-amb-dur')).toBe('');
  });

  it('re-tap cancels the pending frame and restarts once', () => {
    vi.useFakeTimers();
    const cancel = stubWindow();
    const el = sweepHost();
    triggerSweep(asEl(el));
    vi.advanceTimersByTime(16);
    triggerSweep(asEl(el));
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(el.getAttribute('data-sweep')).toBe('armed');
    vi.advanceTimersByTime(32);
    expect(el.getAttribute('data-sweep')).toBe('run');
  });

  it('skips reduced motion and detached nodes; cancel and end clear state', () => {
    vi.useFakeTimers();
    stubWindow(true);
    const calm = sweepHost();
    triggerSweep(asEl(calm));
    expect(calm.getAttribute('data-sweep')).toBeNull();

    stubWindow();
    const gone = sweepHost();
    triggerSweep(asEl(gone));
    gone.isConnected = false;
    vi.advanceTimersByTime(32);
    expect(gone.getAttribute('data-sweep')).toBe('armed');
    cancelSweep(asEl(gone));
    expect(gone.getAttribute('data-sweep')).toBeNull();

    const done = sweepHost();
    done.setAttribute('data-sweep', 'run');
    clearSweepOnEnd(asEl(done), 'dr-amb-sweep-rtl');
    expect(done.getAttribute('data-sweep')).toBe('run');
    clearSweepOnEnd(asEl(done), 'dr-sweep-rtl');
    expect(done.getAttribute('data-sweep')).toBeNull();
  });
});
