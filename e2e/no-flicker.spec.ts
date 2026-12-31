import { expect, test, type Page } from '@playwright/test';
import { brightness, darkestDip, recordTabFrames, watchLayers } from './flickerProbe';
import { gotoDashboard } from './helpers';

/** Records every place the sticky header was painted, frame by frame. */
async function watchHeader(page: Page) {
  await page.evaluate(() => {
    const w = window as Window & { __tops?: Set<number> };
    const tops = (w.__tops = new Set<number>());
    const step = () => {
      tops.add(Math.round(document.querySelector('header')!.getBoundingClientRect().top));
      requestAnimationFrame(step);
    };
    step();
  });
}

// A test PC on mains power reports 100%, which raises the charging alert over the page being measured.
test.beforeEach(({ page }) => page.addInitScript(() => {
  Object.defineProperty(Navigator.prototype, 'getBattery', { configurable: true, value: undefined });
}));

test.describe('No flicker', () => {
  test('the header stays put while a drawer opens and closes on a scrolled page', async ({ page }) => {
    await gotoDashboard(page);
    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(700);
    await watchHeader(page);

    await page.getByRole('button', { name: /الإعدادات/ }).first().click();
    await expect(page.locator('body')).toHaveAttribute('data-scroll-locked', /.+/);
    await expect(page.getByRole('dialog').first()).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked', /.+/);

    const seen = await page.evaluate(() => [...(window as Window & { __tops?: Set<number> }).__tops!]);
    expect(seen).toEqual([0]);
    expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(700);
  });

  test('nothing animates in the background, and it all resumes', async ({ page }) => {
    await gotoDashboard(page);
    const setVisibility = (state: DocumentVisibilityState) => page.evaluate((next) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => next });
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => next === 'hidden' });
      document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
    }, state);
    const running = () => page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length);

    await expect.poll(running).toBeGreaterThan(0);
    await setVisibility('hidden');
    await expect.poll(running).toBe(0);
    await setVisibility('visible');
    await expect.poll(running).toBeGreaterThan(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-app-bg', /.*/);
  });
});

// The design viewport, and what the OnePlus 12R really gives the app.
const SCREENS = [
  { name: '421x926', use: {} },
  { name: 'OnePlus 12R', use: { viewport: { width: 361, height: 738 }, deviceScaleFactor: 3.5 } },
];

for (const screen of SCREENS) {
  test.describe(`No blank flash, ${screen.name}`, () => {
    test.use(screen.use);
    test.setTimeout(45_000);

    const nav = (page: Page, name: RegExp) => page.locator('nav.fixed').getByRole('button', { name });
    const openTab = async (page: Page, name: RegExp) => {
      await nav(page, name).click();
      await expect(nav(page, name)).toHaveAttribute('aria-current', 'page');
    };
    const scrollTo = async (page: Page, y: number) => {
      await page.evaluate((top) => window.scrollTo(0, top), y);
      await expect.poll(() => page.evaluate(() => Math.round(window.scrollY))).toBe(y);
    };
    const settle = (page: Page) => page.waitForTimeout(600);

    test('keeps the big layers through tabs, sub-tabs, drawers and sheets', async ({ page }) => {
      await gotoDashboard(page);
      await settle(page);
      const layers = await watchLayers(page);
      await expect.poll(() => layers.stars().length).toBe(3);
      const stars = layers.stars();
      const fullPage = layers.page();
      expect(fullPage.length).toBeGreaterThan(0);

      await page.getByRole('button', { name: /الإعدادات/ }).first().click();
      await expect(page.locator('body')).toHaveAttribute('data-scroll-locked', /.+/);
      await settle(page);
      expect(layers.page(), 'drawer open').toEqual(fullPage);
      await page.keyboard.press('Escape');
      await expect(page.locator('body')).not.toHaveAttribute('data-scroll-locked', /.+/);
      await settle(page);
      expect(layers.page(), 'drawer closed').toEqual(fullPage);

      await page.getByRole('button', { name: 'أضف أول علاج' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await settle(page);
      expect(layers.page(), 'sheet open').toEqual(fullPage);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toBeHidden();
      await settle(page);
      expect(layers.page(), 'sheet closed').toEqual(fullPage);

      for (const name of ['المهام', 'الجدول', 'غدًا', 'المنتهي', 'اليوم']) {
        const subTab = page.getByRole('tab', { name }).first();
        await subTab.click();
        await expect(subTab).toHaveAttribute('aria-selected', 'true');
        await settle(page);
        expect(layers.stars(), name).toEqual(stars);
      }
      for (const name of [/المساعد/, /اليوم/, /ويندوز|الهاتف/, /اليوم/]) {
        await openTab(page, name);
        await settle(page);
        expect(layers.stars(), String(name)).toEqual(stars);
      }

      const peak = layers.peak();
      expect(peak.count).toBeLessThanOrEqual(36);
      expect(peak.screens).toBeLessThanOrEqual(24);
    });

    test('a tab switch on a scrolled page moves nothing but the pill, sideways', async ({ page }) => {
      await gotoDashboard(page);
      await settle(page);
      await scrollTo(page, 600);
      for (const name of [/المساعد/, /اليوم/]) {
        const frames = await recordTabFrames(page, () => openTab(page, name));
        expect(new Set(frames.map((f) => f.pillTop)).size, 'pill height').toBe(1);
        const switching = frames.filter((f) => f.panels.length > 1 && f.panels.some((p) => p.opacity > 0 && p.opacity < 1));
        expect(switching.length).toBeGreaterThan(0);
        for (const f of switching) expect(Math.max(...f.panels.map((p) => p.opacity)), 'one tab is always solid').toBe(1);
        const [before] = frames[0].panels;
        for (const f of switching) expect(f.panels.map((p) => p.top), 'the leaving tab stays put').toContain(before.top);
      }
      expect(await page.evaluate(() => Math.round(window.scrollY))).toBe(600);
    });

    /** Runs each step while filming it: no frame may be darker than both the start and the end of its step. */
    const expectNoDip = async (page: Page, steps: [name: string, run: () => Promise<unknown>][]) => {
      // The drifting card light only ever adds brightness, at random moments, so it would skew the start and end readings.
      await page.addStyleTag({ content: '[data-sweep]::after, [data-ambient-sweep]::after { display: none !important; }' });
      const { cdp } = await watchLayers(page);
      const dips: Record<string, number> = {};
      for (const [name, run] of steps) dips[name] = darkestDip(await brightness(page, cdp, run));
      for (const [name, dip] of Object.entries(dips)) expect(dip, `${name}: ${JSON.stringify(dips)}`).toBeGreaterThan(0.85);
    };

    test('no tab or sub-tab switch goes darker than where it starts or lands', async ({ page }) => {
      await gotoDashboard(page);
      await settle(page);
      const subTab = (name: string) => page.getByRole('tab', { name, exact: true }).first();
      const openSubTab = async (name: string) => {
        await subTab(name).click();
        await expect(subTab(name)).toHaveAttribute('aria-selected', 'true');
      };
      await expectNoDip(page, [
        ['assistant', () => openTab(page, /المساعد/)],
        ['today', () => openTab(page, /اليوم/)],
      ]);
      await subTab('المهام').evaluate((el) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 120));
      await settle(page);
      await expectNoDip(page, ['المهام', 'الجدول', 'المنتهي', 'اليوم', 'غدًا', 'اليوم'].map((name, i) => [`${i} ${name}`, () => openSubTab(name)]));
    });

    test('a sub-tab switch moves the cards below once, not through every frame', async ({ page }) => {
      await gotoDashboard(page);
      await settle(page);
      const meds = page.getByRole('heading', { name: 'العلاجات' });
      await meds.evaluate((el) => {
        const w = window as Window & { __spots?: Set<number> };
        const spots = (w.__spots = new Set<number>());
        const step = () => { spots.add(Math.round(el.getBoundingClientRect().top + window.scrollY)); requestAnimationFrame(step); };
        step();
      });
      await page.getByRole('tab', { name: 'المهام', exact: true }).first().click();
      await settle(page);
      const spots = await page.evaluate(() => [...(window as Window & { __spots?: Set<number> }).__spots!]);
      expect(spots.length, spots.join(' ')).toBeGreaterThan(1);
      expect(spots.length, spots.join(' ')).toBeLessThanOrEqual(3);
    });

    test('a sheet keeps its size and its rows in place while it opens and closes', async ({ page }) => {
      await gotoDashboard(page);
      const openers = [
        page.getByRole('button', { name: 'أضف أول علاج' }),
        page.getByRole('button', { name: 'أضف أول عادة' }),
        page.getByRole('button', { name: 'إضافة مهمة' }).first(),
      ];
      for (const opener of openers) {
        await opener.scrollIntoViewIfNeeded();
        await settle(page);
        await page.evaluate(() => {
          const w = window as Window & { __sizes?: Set<string>; __stop?: boolean };
          const sizes = (w.__sizes = new Set<string>());
          w.__stop = false;
          const step = () => {
            if (w.__stop) return;
            const panel = document.querySelector<HTMLElement>('[data-sweep-scope="modal"]');
            if (panel) {
              const box = panel.getBoundingClientRect();
              const heading = panel.querySelector('h2, input')?.getBoundingClientRect();
              sizes.add(`${Math.round(box.width)} ${Math.round((heading?.top ?? 0) - box.top)}`);
            }
            requestAnimationFrame(step);
          };
          step();
        });
        await opener.click();
        await expect(page.getByRole('dialog').first()).toBeVisible();
        await settle(page);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog').first()).toBeHidden();
        const sizes = await page.evaluate(() => [...Object.assign(window as Window & { __sizes?: Set<string> }, { __stop: true }).__sizes!]);
        expect(sizes.length, sizes.join(' | ')).toBeGreaterThan(0);
        const spread = (i: number) => { const n = sizes.map((v) => Number(v.split(' ')[i])); return Math.max(...n) - Math.min(...n); };
        expect(spread(0), sizes.join(' | ')).toBe(0);
        expect(spread(1), sizes.join(' | ')).toBeLessThanOrEqual(1);
      }
    });

    test('no sheet or drawer goes darker than where it starts or lands', async ({ page }) => {
      await gotoDashboard(page);
      const add = page.getByRole('button', { name: 'أضف أول علاج' });
      await add.scrollIntoViewIfNeeded();
      await settle(page);
      const dialog = page.getByRole('dialog').first();
      const close = async () => { await page.keyboard.press('Escape'); await expect(dialog).toBeHidden(); };
      await expectNoDip(page, [
        ['sheet open', async () => { await add.click(); await expect(dialog).toBeVisible(); }],
        ['sheet close', close],
        ['settings open', async () => { await page.getByRole('button', { name: /الإعدادات/ }).first().click(); await expect(dialog).toBeVisible(); }],
        ['settings close', close],
      ]);
    });
  });
}
