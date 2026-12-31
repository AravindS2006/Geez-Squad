import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { browserCookies, createSignedInFixture } from '../../scripts/a11y-signed-in-fixture.mjs';
import { dailyCheckInSkipKey } from '../../src/lib/daily-check-in';
import { studioToday } from '../../src/lib/studio-operations';

test('phone totals reach only the chosen coach and a weekly calendar downloads', async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(90000);
  const db = new PrismaClient();
  const fixture = await createSignedInFixture(db, baseURL);
  const member = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const coach = await browser.newContext({ viewport: { width: 390, height: 844 } });
  try {
    if (!('id' in fixture.trainee) || typeof fixture.trainee.id !== 'string')
      throw new Error('The fixture must create a trainee account.');
    await member.addCookies(browserCookies(fixture.trainee, baseURL));
    await coach.addCookies(browserCookies(fixture.coach, baseURL));
    await member.addInitScript(
      ([key, day]) => localStorage.setItem(key, day),
      [dailyCheckInSkipKey(fixture.trainee.id), studioToday()],
    );
    const page = await member.newPage();
    await page.goto('/app?view=dashboard');
    await page.getByText('Manage activity', { exact: true }).click();
    await page.getByRole('button', { name: 'Create pairing code' }).click();
    await expect(page.getByRole('button', { name: 'Copy pairing code' })).toBeVisible();
    await page.getByRole('button', { name: 'Cancel pairing' }).click();
    await expect(page.getByRole('button', { name: 'Create pairing code' })).toBeVisible();
    await page.locator('input[type=file][accept*="json"]').setInputFiles({
      name: 'health.json',
      mimeType: 'application/json',
      buffer: Buffer.from(
        JSON.stringify({
          version: 1,
          source: 'Health Connect',
          days: [{ date: studioToday(), steps: 4201, sleepMinutes: 428 }],
        }),
      ),
    });
    await page.getByRole('button', { name: 'Save privately' }).click();
    await expect(page.getByText('Health Connect · Private').first()).toBeVisible();
    await page.getByRole('button', { name: /Share all 1 displayed records with Coach/ }).click();
    await expect(page.getByText('Health Connect · Shared with coach')).toBeVisible();
    const review = await coach.newPage();
    await review.goto('/app?view=coaching');
    await review
      .locator('button')
      .filter({ has: review.locator('strong').filter({ hasText: /^Trainee$/ }) })
      .first()
      .click();
    await expect(review.getByRole('dialog').getByText('7h 8m').first()).toBeVisible();
    await page.goto('/app?view=sessions');
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: /Export week/ }).click();
    expect((await download).suggestedFilename()).toMatch(/\.ics$/);
  } finally {
    await member.close();
    await coach.close();
    await fixture.cleanup();
    await db.$disconnect();
  }
});
