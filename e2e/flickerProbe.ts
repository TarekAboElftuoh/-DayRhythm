import type { CDPSession, Page } from '@playwright/test';

interface Layer { layerId: string; width: number; height: number; drawsContent: boolean }

/** Follows the compositor's layers. A layer that gets a new id was thrown away and has to be drawn again. */
export async function watchLayers(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const view = page.viewportSize()!;
  let layers: Layer[] = [];
  let peakCount = 0;
  let peakScreens = 0;
  await cdp.send('DOM.enable');
  cdp.on('LayerTree.layerTreeDidChange', (event) => {
    if (!event.layers) return;
    layers = event.layers.filter((l) => l.drawsContent);
    peakCount = Math.max(peakCount, layers.length);
    peakScreens = Math.max(peakScreens, layers.reduce((sum, l) => sum + l.width * l.height, 0) / (view.width * view.height));
  });
  await cdp.send('LayerTree.enable');
  const ids = (pick: (l: Layer) => boolean) => layers.filter(pick).map((l) => l.layerId).sort();
  return {
    cdp,
    stars: () => ids((l) => l.width > view.width * 1.5 && Math.abs(l.width - l.height) < 1),
    page: () => ids((l) => Math.round(l.width) === view.width && l.height > view.height * 1.5),
    peak: () => ({ count: peakCount, screens: peakScreens }),
  };
}

/** Mean brightness of the content area for each painted frame while `run` plays. */
export async function brightness(page: Page, cdp: CDPSession, run: () => Promise<unknown>, settleMs = 700): Promise<number[]> {
  const shots: string[] = [];
  const onFrame = (event: { data: string; sessionId: number }) => {
    shots.push(event.data);
    void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => undefined);
  };
  cdp.on('Page.screencastFrame', onFrame);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, maxWidth: 361, maxHeight: 738, everyNthFrame: 1 });
  await page.waitForTimeout(150);
  await run();
  await page.waitForTimeout(settleMs);
  await cdp.send('Page.stopScreencast');
  cdp.off('Page.screencastFrame', onFrame);
  return page.evaluate(async (frames) => {
    const out: number[] = [];
    const ctx = new OffscreenCanvas(90, 184).getContext('2d', { willReadFrequently: true })!;
    for (const data of frames) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      ctx.drawImage(await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })), 0, 0, 90, 184);
      const px = ctx.getImageData(0, 20, 90, 140).data;
      let sum = 0;
      for (let i = 0; i < px.length; i += 4) sum += px[i] * 0.3 + px[i + 1] * 0.59 + px[i + 2] * 0.11;
      out.push(sum / (px.length / 4));
    }
    return out;
  }, shots);
}

/** Lowest frame as a share of the darker end: 1 means the switch never got darker than where it starts or lands. */
export const darkestDip = (luma: number[]) => Math.min(...luma) / Math.min(luma[0], luma.at(-1)!);

export interface TabFrame { pillTop: number; panels: { top: number; opacity: number }[] }

/** Records, every frame, where the nav pill and each tab panel are. */
export async function recordTabFrames(page: Page, run: () => Promise<unknown>): Promise<TabFrame[]> {
  await page.evaluate(() => {
    const w = window as Window & { __frames?: TabFrame[]; __stop?: boolean };
    const frames: TabFrame[] = (w.__frames = []);
    w.__stop = false;
    const step = () => {
      if (w.__stop) return;
      const pill = [...document.querySelectorAll<HTMLElement>('nav.fixed .glass-pill-active')].find((e) => e.offsetWidth);
      frames.push({
        pillTop: Math.round(pill?.getBoundingClientRect().top ?? -1),
        panels: [...document.querySelectorAll<HTMLElement>('main > div > div[style*="opacity"]')].map((e) => ({
          top: Math.round(e.getBoundingClientRect().top), opacity: Number(getComputedStyle(e).opacity),
        })),
      });
      requestAnimationFrame(step);
    };
    step();
  });
  await run();
  await page.waitForTimeout(700);
  return page.evaluate(() => {
    const w = window as Window & { __frames?: TabFrame[]; __stop?: boolean };
    w.__stop = true;
    return w.__frames!;
  });
}
