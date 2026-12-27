import { expect, test } from '@playwright/test';
import { gotoDashboard, seedOfflineMedication } from './helpers';

test.describe('Hydration & Medications flows', () => {
  test('logs a hydration cup and toggles the Hydration History dropdown', async ({ page }) => {
    await gotoDashboard(page);

    // Log the first unlogged hydration cup tile.
    const firstCup = page.locator('button[aria-label^="كوب "][aria-pressed="false"]').first();
    await expect(firstCup).toBeVisible();
    const cupLabel = await firstCup.getAttribute('aria-label');
    await firstCup.click();

    const toggledCup = page.locator('button[aria-label^="كوب "][aria-pressed="true"]').first();
    await expect(toggledCup).toBeVisible();
    if (cupLabel) {
      expect(await toggledCup.getAttribute('aria-label')).toContain(cupLabel.split(' · ')[0]);
    }

    // Toggle Hydration History ("سجل الترطيب") dropdown open and closed.
    const historyToggle = page.getByRole('button', { name: /سجل الترطيب/ });
    const historyPanel = page.locator('#hydration-log-dropdown');

    await expect(historyToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(historyPanel).toBeHidden();

    await historyToggle.click();
    await expect(historyToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(historyPanel).toBeVisible();
    await expect(page.getByRole('list', { name: 'سجل الترطيب لآخر 7 أيام' })).toBeVisible();

    await historyToggle.click();
    await expect(historyToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(historyPanel).toBeHidden();
  });

  test('logs a medication dose from the main card in offline state', async ({ page }) => {
    await seedOfflineMedication(page);
    await gotoDashboard(page);

    const medCard = page.locator('article[aria-label="فيتامين د"]');
    await expect(medCard).toBeVisible();

    const doseBtn = medCard.locator('button[aria-label^="تسجيل جرعة"]').first();
    await expect(doseBtn).toBeVisible();
    await expect(doseBtn).toHaveAttribute('aria-pressed', 'false');
    const doseTimeText = (await doseBtn.locator('bdi').first().innerText()).trim();

    await doseBtn.click();

    const loggedDoseBtn = medCard.locator('button[aria-label^="إلغاء تسجيل جرعة"]').first();
    await expect(loggedDoseBtn).toBeVisible();
    await expect(loggedDoseBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(loggedDoseBtn.locator('svg.lucide-check')).toBeVisible();
    await expect(loggedDoseBtn).toContainText(doseTimeText);
  });
});
