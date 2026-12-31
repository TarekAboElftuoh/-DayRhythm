import { expect, test, type Page } from '@playwright/test';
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
