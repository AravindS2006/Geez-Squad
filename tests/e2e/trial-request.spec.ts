import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { provisionTestAdmin } from './support/admin';

test('website trial sends one enquiry to the landing studio', async ({ page }) => {
  if (!process.env.DATABASE_URL?.startsWith('file:')) throw new Error('Local SQLite fixture only.');
  const db = new PrismaClient();
  const key = randomUUID();
  const name = 'Trial ' + key;
  const email = 'trial-' + key + '@example.test';
  const headers = { Origin: 'http://localhost:3000' };
  try {
    const user = await db.user.create({
      data: { name: 'Trial admin', email, emailVerified: true, id: key },
    });
    await provisionTestAdmin(db, user.id);
    const studio = await db.studio.findFirstOrThrow({
      where: {
        status: 'active',
        ...(process.env.LANDING_STUDIO_ID ? { id: process.env.LANDING_STUDIO_ID } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await page.getByRole('button', { name: 'Menu', exact: true }).click();
    await expect(
      page.getByRole('dialog').getByRole('link', { name: 'Member login' }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Start a free trial' }).click();
    const dialog = page.getByRole('dialog', { name: 'Request a free trial' });
    await dialog.getByLabel('Your name').fill(name);
    await dialog.getByLabel('Mobile number').fill('9999999999');
    await dialog.getByLabel('Live online').check();
    await dialog.getByLabel('Training goal').selectOption('Improve mobility');
    await dialog.getByRole('checkbox').check();
    await dialog.getByRole('button', { name: 'Send trial request' }).click();
    await expect(dialog.getByRole('alert')).toContainText('10-digit');
    await dialog.getByLabel('Mobile number').fill('8362941750');
    await dialog.getByRole('button', { name: 'Send trial request' }).click();
    await expect(page.getByRole('dialog', { name: 'Request received' })).toBeVisible();
    const data = {
      name,
      code: '+91',
      phone: '8362941750',
      place: 'Live online',
      goal: 'Improve mobility',
      consent: true,
    };
    expect((await page.request.post('/api/trials', { headers, data })).ok()).toBe(true);
    for (const bad of [{ consent: false }, { studioId: studio.id }, { phone: '1234567890' }]) {
      expect(
        (await page.request.post('/api/trials', { headers, data: { ...data, ...bad } })).ok(),
      ).toBe(false);
    }
    expect(await db.studioEnquiry.findMany({ where: { name } })).toEqual([
      expect.objectContaining({
        studioId: studio.id,
        stage: 'new',
        source: 'Website',
        interest: 'Free trial · Live online',
        note: data.goal,
        phone: data.phone,
      }),
    ]);
  } finally {
    await db.studioEnquiry.deleteMany({ where: { name } });
    await db.user.deleteMany({ where: { id: key, email } });
    await db.$disconnect();
  }
});
