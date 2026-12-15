import { expect, type Page } from '@playwright/test';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost']);

/**
 * Keeps E2E smoke runs deterministic and offline-safe by fulfilling
 * external API requests (weather, Google, Firebase, Sentry) locally.
 */
export async function stubExternalNetwork(page: Page): Promise<void> {
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (LOCAL_HOSTS.has(url.hostname)) {
      return route.continue();
    }
    return route.fulfill({ status: 204, body: '' });
  });
}

/** Navigates to the main dashboard and waits for core cards to render. */
export async function gotoDashboard(page: Page): Promise<void> {
  await stubExternalNetwork(page);
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'العلاجات' })).toBeVisible();
  await expect(page.getByRole('button', { name: /سجل الترطيب/ })).toBeVisible();
}

/** Seeds one deterministic medication into localStorage before page scripts run. */
export async function seedOfflineMedication(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const meds = [
      {
        id: 'med-smoke-1',
        name: 'فيتامين د',
        time24: '09:00',
        times24: ['09:00', '21:00'],
        doseNote: '1000 وحدة',
        takenDateKey: '',
        takenDosesToday: [],
        calendarEventId: '',
        remainingDoses: 12,
        totalDoses: 30,
        refillAlertDays: 3,
      },
    ];
    localStorage.setItem('dayrhythm_medications_v1', JSON.stringify(meds));
    localStorage.setItem('dayrhythm_medications_updated_at_v1', String(Date.now()));
  });
}
