import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestAdmin } from './support/admin';

test('trial and free quest are visible on the first phone screen', async ({ page }) => {
  for (const width of [360, 390, 1440]) {
    await page.setViewportSize({ width, height: width === 360 ? 740 : 844 });
    await page.goto('/');
    for (const control of [
      page.getByRole('button', { name: 'Request a free trial' }),
      page.getByRole('link', { name: 'Try a free quest' }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await page.getByRole('link', { name: 'Try a free quest' }).click();
  await expect(page.getByRole('button', { name: 'Join for free' })).toBeVisible();
  await page.goto('/quests?from=instagram&month=2001-01');
  await expect(page.getByText(/different month/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join for free' })).toHaveCount(0);
  await page.goto('/#challenges');
  await expect(page).toHaveURL(/\/quests$/);
});

test('Instagram quest reaches only the landing studio and a retry preserves staff work', async ({
  page,
}) => {
  if (!process.env.DATABASE_URL?.startsWith('file:')) throw new Error('Local SQLite fixture only.');
  const db = new PrismaClient();
  const id = randomUUID(),
    name = 'Quest ' + id,
    email = id + '@example.test';
  const headers = {
    Origin: 'http://localhost:3000',
    'x-real-ip': '2001:db8:' + randomBytes(2).toString('hex') + '::1',
  };
  await page.context().setExtraHTTPHeaders({ 'x-real-ip': headers['x-real-ip'] });
  try {
    await db.user.create({ data: { id, name, email, emailVerified: true } });
    await provisionTestAdmin(db, id);
    const studio = await db.studio.findFirstOrThrow({
      where: {
        status: 'active',
        ...(process.env.LANDING_STUDIO_ID ? { id: process.env.LANDING_STUDIO_ID } : {}),
      },
      orderBy: { createdAt: 'asc' },
    });
    const campaign = await db.showcaseEntry.create({
      data: {
        studioId: studio.id,
        createdById: id,
        kind: 'challenge',
        name: 'The stairs quest',
        position: -1000,
        month: new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7),
      },
    });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/quests?from=instagram&month=' + campaign.month);
    await expect(page.getByRole('heading', { name: campaign.name })).toBeVisible();
    await page.getByRole('button', { name: 'Join for free' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByLabel('Your name').fill(name);
    await dialog.getByLabel('Mobile number').fill('8362941750');
    await dialog.getByLabel('Live online').check();
    await dialog.getByLabel(/more easily/).selectOption('Climb stairs');
    await dialog.getByRole('checkbox').check();
    const pending = page.waitForRequest((r) => r.url().endsWith('/api/trials'));
    await dialog.getByRole('button', { name: 'Send quest request' }).click();
    const data = (await pending).postDataJSON();
    await expect(dialog).toContainText('Your place is pending');
    const saved = await db.studioEnquiry.findFirstOrThrow({ where: { name } });
    expect(saved).toMatchObject({
      studioId: studio.id,
      stage: 'new',
      note: 'Climb stairs',
      source: 'Instagram',
      interest: expect.stringContaining('The stairs quest · Live online'),
    });
    await db.studioEnquiry.update({
      where: { id: saved.id },
      data: { stage: 'contacted', note: 'Staff edit' },
    });
    const send = async (extra: object) =>
      (await page.request.post('/api/trials', { headers, data: { ...data, ...extra } })).status();
    expect(await send({})).toBe(200);
    expect(await send({ studioId: 'other' })).toBe(400);
    expect(await send({ consent: false })).toBe(400);
    await db.showcaseEntry.update({ where: { id: campaign.id }, data: { published: false } });
    expect(await send({})).toBe(409);
    expect(await db.studioEnquiry.findMany({ where: { name } })).toEqual([
      expect.objectContaining({ id: saved.id, stage: 'contacted', note: 'Staff edit' }),
    ]);
  } finally {
    await db.studioEnquiry.deleteMany({ where: { name } });
    await db.showcaseEntry.deleteMany({ where: { createdById: id } });
    await db.user.deleteMany({ where: { id, email } });
    await db.$disconnect();
  }
});
