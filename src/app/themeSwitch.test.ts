import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyThemeSwitch } from './themeSwitch';

describe('themeSwitch', () => {
  const classes = new Set<string>();
  let metaContent = '#000000';
  let setThemeChrome: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.useFakeTimers();
    classes.clear();
    metaContent = '#000000';
    setThemeChrome = vi.fn();

    vi.stubGlobal('document', {
      visibilityState: 'visible',
      documentElement: {
        classList: {
          add: (...tokens: string[]) => tokens.forEach((t) => classes.add(t)),
          remove: (...tokens: string[]) => tokens.forEach((t) => classes.delete(t)),
          toggle: (token: string, force?: boolean) => {
            const next = force ?? !classes.has(token);
            if (next) classes.add(token);
            else classes.delete(token);
            return next;
          },
          contains: (token: string) => classes.has(token),
        },
      },
      querySelector: () => ({
        setAttribute: (_name: string, val: string) => {
          metaContent = val;
        },
      }),
    });

    vi.stubGlobal('window', {
      setTimeout: globalThis.setTimeout.bind(globalThis),
      clearTimeout: globalThis.clearTimeout.bind(globalThis),
      requestAnimationFrame: (cb: FrameRequestCallback) =>
        globalThis.setTimeout(() => cb(0), 16) as unknown as number,
      cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
      DayRhythmNative: { setThemeChrome },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('flips theme-sun immediately and defers commit + native chrome sync after paint on Android', () => {
    const commit = vi.fn();
    const usedVT = applyThemeSwitch(true, commit, false);

    expect(usedVT).toBe(false);
    expect(classes.has('theme-sun')).toBe(true);
    expect(metaContent).toBe('#F3F1EC');
    expect(commit).not.toHaveBeenCalled();
    expect(setThemeChrome).not.toHaveBeenCalled();

    vi.runAllTimers();

    expect(commit).toHaveBeenCalledTimes(1);
    expect(setThemeChrome).toHaveBeenCalledTimes(1);
    expect(setThemeChrome).toHaveBeenCalledWith(true);
    expect(classes.has('theme-anim')).toBe(false);
  });

  it('cancels stale commit and native chrome calls on rapid toggles', () => {
    const firstCommit = vi.fn();
    const secondCommit = vi.fn();

    applyThemeSwitch(true, firstCommit, false);
    applyThemeSwitch(false, secondCommit, false);

    vi.runAllTimers();

    expect(firstCommit).not.toHaveBeenCalled();
    expect(secondCommit).toHaveBeenCalledTimes(1);
    expect(setThemeChrome).toHaveBeenCalledTimes(1);
    expect(setThemeChrome).toHaveBeenCalledWith(false);
    expect(classes.has('theme-sun')).toBe(false);
  });

  it.each([['hidden', false], ['visible', true]] as const)('lands in one step on a %s page returning to the app', (visibility, instant) => {
    const startViewTransition = vi.fn();
    Object.assign(document, { visibilityState: visibility, startViewTransition });
    const commit = vi.fn();
    expect(applyThemeSwitch(true, commit, false, instant)).toBe(true);
    expect(classes).toEqual(new Set(['theme-sun']));
    expect(commit).toHaveBeenCalledTimes(1);
    expect(setThemeChrome).toHaveBeenCalledWith(true);
    expect(startViewTransition).not.toHaveBeenCalled();
  });
});
