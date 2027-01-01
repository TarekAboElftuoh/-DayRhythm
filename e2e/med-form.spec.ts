import { expect, test, type Page } from '@playwright/test';
import { gotoDashboard, seedOfflineMedication } from './helpers';

const sheet = (page: Page) => page.getByRole('dialog');
const save = (page: Page) => sheet(page).getByRole('button', { name: 'حفظ' });
const times = (page: Page) => sheet(page).getByRole('group', { name: 'مواعيد الجرعات' });

async function openAdd(page: Page, name = 'كونكور 5') {
  await gotoDashboard(page);
  await page.getByRole('button', { name: 'أضف أول علاج' }).click();
  await sheet(page).getByRole('textbox', { name: 'اسم الدواء' }).fill(name);
}
const preset = (page: Page, name: RegExp) => sheet(page).getByRole('group', { name: 'كيف تأخذه؟' }).getByRole('button', { name }).click();
const stored = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('dayrhythm_medications_v1') ?? '[]'));

test('one tap on a preset fills the times and saves them', async ({ page }) => {
  await openAdd(page, 'أوجمنتين 1 جم');
  await expect(save(page)).toBeDisabled();
  await preset(page, /مرتين يومياً/);
  await sheet(page).getByRole('button', { name: 'مع الأكل', exact: true }).click();
  await save(page).click();
  await expect(sheet(page)).toBeHidden();
  const [med] = await stored(page);
  expect(med).toMatchObject({ name: 'أوجمنتين 1 جم', doseNote: 'مع الأكل' });
  expect(Object.keys(med.doseAnchors ?? {})).toEqual([]);
  expect(med.times24).toHaveLength(2);
});

test('the prayer preset stores links, and a custom dose can follow sleep', async ({ page }) => {
  await openAdd(page);
  await preset(page, /مع الصلوات/);
  await sheet(page).getByRole('button', { name: 'العصر' }).click();
  await expect(times(page).getByRole('button')).toHaveCount(3);
  await sheet(page).getByRole('button', { name: /تغيير/ }).click();
  await preset(page, /مخصّص/);
  await times(page).getByRole('button', { name: 'جرعة', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'نوم', exact: true }).click();
  await save(page).click();
  const [med] = await stored(page);
  expect(Object.values(med.doseAnchors).map((a) => (a as { ref: string }).ref).sort()).toEqual(['asr', 'dhuhr', 'maghrib', 'sleep']);
});

test('a dose moves by its buttons and by dragging its dot', async ({ page }) => {
  await openAdd(page);
  await preset(page, /مرة يومياً/);
  const dose = times(page).getByRole('button').first();
  const before = await dose.innerText();
  await dose.click();
  await sheet(page).getByRole('button', { name: '5 دقائق أبعد' }).click();
  await expect(dose).not.toHaveText(before);
  await page.waitForTimeout(400);
  const strip = sheet(page).getByRole('slider');
  const nudged = await dose.innerText();
  const box = (await strip.boundingBox())!;
  const now = Number(await strip.getAttribute('aria-valuenow'));
  const y = box.y + box.height / 2;
  // A tap far from the dot selects, it does not move.
  await page.mouse.click(box.x + box.width * 0.5, y);
  await expect(dose).toHaveText(nudged);
  await page.mouse.move(box.x + box.width * 0.5, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, y, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => Number(await strip.getAttribute('aria-valuenow'))).toBeGreaterThan(now + 60);
});

test('closing with edits asks first', async ({ page }) => {
  await openAdd(page);
  await page.keyboard.press('Escape');
  const ask = sheet(page).getByRole('alertdialog');
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'متابعة' }).click();
  await expect(sheet(page).getByRole('textbox', { name: 'اسم الدواء' })).toHaveValue('كونكور 5');
  await page.keyboard.press('Escape');
  await ask.getByRole('button', { name: 'تجاهل' }).click();
  await expect(sheet(page)).toBeHidden();
});

test('editing opens with the schedule folded and keeps every control at 44px', async ({ page }) => {
  await seedOfflineMedication(page);
  await gotoDashboard(page);
  const card = page.locator('article[aria-label="فيتامين د"]');
  await card.getByRole('button').first().click();
  await page.getByRole('button', { name: /تعديل/ }).first().click();
  const editor = page.getByRole('dialog', { name: 'تعديل علاج' });
  await expect(editor.getByRole('button', { name: 'مرتين يومياً، تغيير' })).toBeVisible();
  await expect(times(page).getByRole('button')).toHaveCount(2);
  await editor.getByRole('button', { name: /تفاصيل اختيارية/ }).click();
  for (const name of [/^الجرعة/, /^الأيام/, /^المخزون/, /^الصيام/, /^أقل فاصل/, /^ملاحظة/]) {
    await editor.getByRole('group', { name: 'تفاصيل اختيارية' }).getByRole('button', { name }).click();
    await page.waitForTimeout(350);
    const bad = await editor.evaluate((root) => [...root.querySelectorAll<HTMLElement>('button, [role="slider"]')]
      .filter((el) => el.getClientRects().length && !el.closest('[inert]') && !el.matches('.glass-switch'))
      .map((el) => ({ label: el.getAttribute('aria-label') ?? el.innerText, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.width < 43.5 || box.height < 43.5)
      .map(({ label, box }) => `${label} ${box.width}x${box.height}`));
    expect(bad).toEqual([]);
  }
  expect(await editor.evaluate((root) => [...root.querySelectorAll('*')].some((el) => el.matches('.overflow-y-auto') && el.scrollWidth > el.clientWidth + 1))).toBe(false);
});

test('the refill action opens the stock panel on its count', async ({ page }) => {
  await seedOfflineMedication(page);
  await page.addInitScript(() => {
    const [med] = JSON.parse(localStorage.getItem('dayrhythm_medications_v1')!);
    localStorage.setItem('dayrhythm_medications_v1', JSON.stringify([{ ...med, remainingDoses: 2 }]));
  });
  await gotoDashboard(page);
  await page.getByRole('button', { name: /^تعديل مخزون/ }).click();
  const count = page.getByRole('dialog', { name: 'تعديل علاج' }).getByRole('button', { name: /^الرصيد المتبقي/ });
  await expect(count).toBeFocused();
  await expect(count).toBeInViewport();
});
