import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { browserCookies, createSignedInFixture } from '../../scripts/a11y-signed-in-fixture.mjs';

test('the coach can opt in, receive one live alert and disable notifications', async ({
  browser,
  baseURL,
}) => {
  const db = new PrismaClient();
  const fixture = await createSignedInFixture(db, baseURL);
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    permissions: ['notifications'],
  });
  try {
    await context.addCookies(browserCookies(fixture.coach, baseURL));
    await context.addInitScript(() => {
      // Capture delivery without showing a real OS alert during the test.
      Object.defineProperty(navigator.serviceWorker, 'getRegistration', {
        value: async () => ({
          active: {},
          showNotification: async (title: string) => {
            sessionStorage.setItem('alerts', (sessionStorage.getItem('alerts') ?? '') + title);
          },
        }),
      });
    });
    const page = await context.newPage();
    const open = () =>
      page.getByRole('button', { name: 'Session and workspace notifications' }).click();
    const alerts = () => page.evaluate(() => sessionStorage.getItem('alerts'));
    await page.goto('/app?view=coaching');
    await open();
    expect(await alerts()).toBeNull();
    await page.getByRole('button', { name: 'Enable notifications' }).click();
    await expect.poll(alerts).toBe('Live session is on');
    await page.reload();
    await open();
    await page.getByRole('button', { name: 'Turn off' }).click();
    await expect(page.getByRole('button', { name: 'Enable notifications' })).toBeVisible();
    expect(await alerts()).toBe('Live session is on');
  } finally {
    await context.close();
    await fixture.cleanup();
    await db.$disconnect();
  }
});
