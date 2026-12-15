import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeGapScrollDelta, findScrollContainer, scrollGapIntoView } from './scrollGapIntoView';

describe('computeGapScrollDelta', () => {
  it('centers a short gap in the clear band', () => {
    // clear band 132..914 (782px); 200px gap centers at top 423.
    expect(computeGapScrollDelta(800, 200, 926, 120)).toBe(800 - 423);
  });

  it('keeps a tall gap anchored where the user tapped when it already spans the clear band', () => {
    // clear band 132..914; gap covers -200..1800 so user stays right where they tapped.
    expect(computeGapScrollDelta(-200, 2000, 926, 120)).toBe(0);
  });

  it('brings top of a tall gap down into view when its top starts below clearTop', () => {
    expect(computeGapScrollDelta(500, 2000, 926, 120)).toBe(500 - 132);
  });

  it('brings bottom of a tall gap up into view when its bottom is above clearBottom', () => {
    // clear band 132..914; gap ends at -1400 + 2000 = 600 < 914 -> delta = 600 - 914 = -314.
    expect(computeGapScrollDelta(-1400, 2000, 926, 120)).toBe(600 - 914);
  });

  it('respects non-window scroll container viewTop and mobile bottomInsetPx', () => {
    // scroller starts at y=48, height=752 -> clearTop=180, clearBottom=788 (608px).
    // 480px gap centers at 180 + (608 - 480) / 2 = 244.
    expect(computeGapScrollDelta(900, 480, 752, 120, 48, 0)).toBe(900 - 244);
    // mobile 421x926 with 72px bottom nav: clearTop=132, clearBottom=842 (710px).
    // 556px gap centers at 132 + (710 - 556) / 2 = 209.
    expect(computeGapScrollDelta(500, 556, 926, 120, 0, 72)).toBe(500 - 209);
  });
});

describe('scrollGapIntoView container & layout-origin behavior', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('scrolls the nearest overflow-y-auto ancestor (borderless main) instead of window', () => {
    const html = {} as HTMLElement;
    const body = { parentElement: html } as HTMLElement;
    const mainScrollBy = vi.fn();
    const main = {
      parentElement: body,
      scrollBy: mainScrollBy,
      getBoundingClientRect: () => ({ top: 48, bottom: 800 }),
    } as unknown as HTMLElement;
    const col = {
      parentElement: main,
      getBoundingClientRect: () => ({ top: -400, bottom: 2000 }),
    } as unknown as HTMLElement;

    const winScrollBy = vi.fn();
    vi.stubGlobal('window', { innerWidth: 1280, innerHeight: 800, scrollBy: winScrollBy });
    vi.stubGlobal('document', { documentElement: html, body });
    vi.stubGlobal('getComputedStyle', (el: unknown) => ({
      overflowY: el === main ? 'auto' : 'visible',
      getPropertyValue: () => '56px',
    }));

    expect(findScrollContainer(col)).toBe(main);
    // Gap at layout topPx=1352 -> viewport rectTop = -400 + 1352 = 952 (off bottom of 800px viewport).
    scrollGapIntoView(col, 1352, 480, false);
    expect(winScrollBy).not.toHaveBeenCalled();
    expect(mainScrollBy).toHaveBeenCalledTimes(1);
    const [{ top, behavior }] = mainScrollBy.mock.calls[0];
    expect(behavior).toBe('smooth');
    expect(top).toBeGreaterThan(600);
  });

  it('falls back to window when no ancestor scrolls vertically and honors reduced motion', () => {
    const html = {} as HTMLElement;
    const body = { parentElement: html } as HTMLElement;
    const col = {
      parentElement: body,
      getBoundingClientRect: () => ({ top: -200, bottom: 1800 }),
    } as unknown as HTMLElement;

    const winScrollBy = vi.fn();
    vi.stubGlobal('window', { innerWidth: 421, innerHeight: 926, scrollBy: winScrollBy });
    vi.stubGlobal('document', { documentElement: html, body });
    vi.stubGlobal('getComputedStyle', () => ({
      overflowY: 'visible',
      getPropertyValue: () => '56px',
    }));

    expect(findScrollContainer(col)).toBe(window);
    scrollGapIntoView(col, 1000, 556, true);
    expect(winScrollBy).toHaveBeenCalledTimes(1);
    expect(winScrollBy.mock.calls[0][0].behavior).toBe('auto');
  });
});
