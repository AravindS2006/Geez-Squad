import { test, expect } from '@playwright/test';
import { randomBytes, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { provisionTestAdmin } from './support/admin';
import { studioToday } from '../../src/lib/studio-operations';

test('staff calendar, equipment and limited reception access', async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120000);
  if (!process.env.DATABASE_URL?.startsWith('file:') || baseURL !== 'http://localhost:3000')
    throw new Error('Isolated localhost database required.');
  const db = new PrismaClient();
  const ids: string[] = [];
  const desk = await browser.newPage({ baseURL, viewport: { width: 390, height: 844 } });
  try {
    for (const actor of [page, desk]) {
      const response = await actor.request.post('/api/auth/sign-up/email', {
        headers: { Origin: baseURL },
        data: {
          name: 'Local tester',
          email: randomUUID() + '@example.test',
          password: randomBytes(24).toString('hex'),
        },
      });
      expect(response.ok()).toBe(true);
      const user = (await response.json()).user;
      ids.push(user.id);
      await db.user.update({ where: { id: user.id }, data: { emailVerified: true } });
      const onboarding = await actor.request.post('/api/command', {
        headers: { Origin: baseURL },
        data: { action: 'onboard', role: 'trainee', name: 'Test employee', adult: true },
      });
      expect(onboarding.ok()).toBe(true);
    }
    const studio = await provisionTestAdmin(db, ids[0]);
    const staff = await db.user.findUniqueOrThrow({ where: { id: ids[1] } });
    await db.studioStaff.create({
      data: {
        studioId: studio.id,
        name: 'Office staff',
        role: 'Reception',
        email: staff.email,
        receptionId: staff.id,
      },
    });
    await db.studioMember.create({
      data: { studioId: studio.id, name: 'Test visitor', joinedOn: studioToday() },
    });
    await desk.goto('/app?view=reception');
    await expect(desk.getByText('No visits yet.')).toBeVisible({ timeout: 30000 });
    await desk.getByRole('searchbox', { name: /Member name/ }).fill('visitor');
    await expect(desk.getByText('No active plan today')).toBeVisible();
    await expect(desk.getByRole('button', { name: 'Check in', exact: true })).toBeDisabled();
    await page.goto('/app?view=resources');
    await page.getByRole('button', { name: 'Save shift' }).click();
    await expect(page.getByRole('button', { name: /06:00/ })).toBeVisible();
    await page.getByRole('button', { name: 'Equipment', exact: true }).click();
    await page.getByLabel('Equipment', { exact: true }).fill('Studio treadmill');
    await page.getByLabel('Inventory tag').fill('T001');
    await page.getByLabel('Next service').fill(studioToday());
    await page.getByRole('button', { name: 'Add equipment' }).click();
    await expect(page.getByText(/T001 · Studio treadmill/)).toBeVisible();
  } finally {
    await desk.close();
    await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
    await db.user.deleteMany({ where: { id: { in: ids } } });
    await db.$disconnect();
  }
});
