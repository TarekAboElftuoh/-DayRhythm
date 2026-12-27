import { expect, test } from '@playwright/test';
import { gotoDashboard } from './helpers';

test.describe('Demo mode flow', () => {
  test('enters demo mode, updates schedule state, and exits cleanly', async ({ page }) => {
    await gotoDashboard(page);

    const scheduleCard = page
      .locator('section')
      .filter({ has: page.getByRole('tablist', { name: 'الجدول والمهام' }) });
    const enterDemoBtn = page.getByRole('button', { name: 'عرض جدول تجريبي' });
    await expect(enterDemoBtn).toBeVisible();

    const beforeText = await scheduleCard.innerText();
    await enterDemoBtn.click();

    // Entering demo mode hides the enter-demo trigger and updates rendered schedule content.
    await expect(enterDemoBtn).toBeHidden();
    await expect
      .poll(async () => (await scheduleCard.innerText()) !== beforeText)
      .toBe(true);

    // Exit demo mode via the real UI exit-demo button.
    const exitDemoBtn = page.getByRole('button', { name: 'إنهاء العرض التجريبي' });
    await expect(exitDemoBtn).toBeVisible();
    await exitDemoBtn.click();

    await expect(exitDemoBtn).toBeHidden();
    await expect(enterDemoBtn).toBeVisible();
  });
});
