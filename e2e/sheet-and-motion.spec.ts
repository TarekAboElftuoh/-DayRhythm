import { expect, test } from '@playwright/test';
import { gotoDashboard } from './helpers';

test.describe('Sheet open/close flow', () => {
  test('closes medication sheet via X button, backdrop tap, and Escape key', async ({ page }) => {
    await gotoDashboard(page);

    const openBtn = page.getByRole('button', { name: 'أضف أول علاج' });
    const dialog = page.getByRole('dialog');

    // 1. Close via X button.
    await openBtn.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'إغلاق' }).click();
    await expect(dialog).toBeHidden();

    // 2. Close via backdrop tap/click (top-left corner outside sheet panel).
    await openBtn.click();
    await expect(dialog).toBeVisible();
    await page.mouse.click(8, 8);
    await expect(dialog).toBeHidden();

    // 3. Close via Escape key.
    await openBtn.click();
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  });
});

test.describe('Reduced-motion smoke check', () => {
  test.use({ reducedMotion: 'reduce' });

  test('renders RTL layout with no console errors or horizontal overflow', async ({ page }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await gotoDashboard(page);

    const layout = await page.evaluate(() => ({
      dir: document.documentElement.dir || getComputedStyle(document.documentElement).direction,
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    }));

    expect(layout.dir).toBe('rtl');
    expect(layout.reducedMotion).toBe(true);
    expect(layout.scrollWidth).toBeLessThanOrEqual(layout.clientWidth + 1);
    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
