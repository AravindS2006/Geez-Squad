import { provisionTestAdmin } from './support/admin';
import { test, expect } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';

process.loadEnvFile('.env');

const testAddress = () =>
  `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`;

test('the public home introduces the studio and keeps the workspace protected', async ({
  page,
}) => {
  const home = await page.request.get('/', { maxRedirects: 0 });
  expect(home.status()).toBe(200);

  const app = await page.request.get('/app', { maxRedirects: 0 });
  expect(app.status()).toBe(307);
  expect(new URL(app.headers().location, app.url()).pathname).toBe('/login');

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Geez Squad' })).toBeVisible();
  // The five logo circles lead with Fuel and cycle through Fuel, Gear (equipment) and Mood.
  const sets = page.getByRole('group', { name: 'Choose what the circles show' });
  await expect(sets.getByRole('button', { name: 'Fuel', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await sets.getByRole('button', { name: 'Gear', exact: true }).click();
  await expect(page.getByRole('list', { name: /^Gear:/ }).getByRole('listitem')).toHaveCount(5);
  await sets.getByRole('button', { name: 'Mood', exact: true }).click();
  await expect(page.getByRole('list', { name: /^Mood:/ }).getByRole('listitem')).toHaveCount(5);
  await sets.getByRole('button', { name: 'Fuel', exact: true }).click();
  await expect(page.getByRole('list', { name: /^Fuel:/ }).getByRole('listitem')).toHaveCount(5);
  await expect(page.getByRole('link', { name: 'Explore the app', exact: true })).toHaveAttribute(
    'href',
    '/demo',
  );
  // Real coaches and programs are public: no login wall.
  await expect(page.getByRole('heading', { name: 'Jeeva Sundaramoorthy' }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Strength & power' })).toBeVisible();
  // The assistant hands visitors to WhatsApp on the studio's number.
  await page.getByRole('button', { name: 'Book a free trial' }).first().click();
  const assistant = page.getByRole('dialog', { name: 'Geez Squad assistant' });
  // The name comes first, is visible while typed, and is used in the message.
  const name = assistant.getByRole('textbox', { name: 'Your name' });
  await name.fill('Asha');
  await expect(name).toHaveValue('Asha');
  await assistant.getByRole('button', { name: 'Continue' }).click();
  // The contact number is required next; the country code is chosen from the visitor's zone.
  await assistant.getByRole('combobox', { name: 'Country code' }).selectOption('+91');
  await assistant.getByRole('textbox', { name: /Contact number/ }).fill('9876543210');
  await assistant.getByRole('button', { name: 'Continue' }).click();
  await expect(assistant.getByText(/Asha! Great to meet you/)).toBeVisible();
  await assistant.getByRole('button', { name: /At the studio/ }).click();
  await assistant.getByRole('button', { name: /Build strength/ }).click();
  // Height and weight are optional.
  await assistant.getByRole('button', { name: 'Skip', exact: true }).click();
  // A studio day comes with the time slot; a later day always offers every slot.
  await assistant.getByRole('group', { name: 'Preferred day' }).getByRole('button').last().click();
  await assistant.getByRole('button', { name: /Evening/ }).click();
  await expect(assistant.getByRole('link', { name: /Send on WhatsApp/ })).toHaveAttribute(
    'href',
    /^https:\/\/wa\.me\/919600064354\?text=.*Name%3A%20Asha.*Preferred%20day%3A%20/,
  );
  await page.keyboard.press('Escape');
  await expect(assistant).toHaveCount(0);
  // Reopening from the launcher resumes the same conversation.
  await page.locator('[data-assistant-launcher]').click();
  await expect(assistant.getByRole('link', { name: /Send on WhatsApp/ })).toBeVisible();
  await assistant.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(assistant).toHaveCount(0);
});

test('training with a coach closes the profile and hands over to the assistant', async ({
  page,
}) => {
  await page.goto('/');
  const card = page.getByRole('button', { name: /Open profile$/ }).first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  const profile = page.getByRole('dialog').first();
  const coach = (await profile.getByRole('heading', { level: 3 }).textContent())!.trim();
  await profile.getByRole('button', { name: /^Train with/ }).click();
  // Only the assistant is open: the profile no longer sits inert on top of it.
  const assistant = page.getByRole('dialog', { name: 'Geez Squad assistant' });
  await expect(assistant).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await assistant.getByRole('textbox', { name: 'Your name' }).fill('Asha');
  await assistant.getByRole('button', { name: 'Continue' }).click();
  await assistant.getByRole('textbox', { name: /Contact number/ }).fill('9876543210');
  await assistant.getByRole('button', { name: 'Continue' }).click();
  await expect(
    assistant.getByText(`Let’s set up your free trial with ${coach.split(/\s+/)[0]}.`, {
      exact: false,
    }),
  ).toBeVisible();
  await assistant.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card).toBeFocused();
});

test('quick answers reply instantly and lead into a request', async ({ page }) => {
  await page.goto('/');
  await page.locator('[data-assistant-launcher]').click();
  const assistant = page.getByRole('dialog', { name: 'Geez Squad assistant' });
  await assistant.getByRole('textbox', { name: 'Your name' }).fill('Ravi');
  await assistant.getByRole('button', { name: 'Continue' }).click();
  await assistant.getByRole('textbox', { name: /Contact number/ }).fill('9876543210');
  await assistant.getByRole('button', { name: 'Continue' }).click();
  await assistant
    .getByRole('group', { name: 'Quick answers' })
    .getByRole('button', { name: /Timings/ })
    .click();
  await expect(assistant.getByText(/Monday to Saturday, 6 AM – 11 PM IST/)).toBeVisible();
  // A typed question that a quick answer covers gets it, with the option to ask a coach.
  await assistant.getByRole('textbox', { name: 'Or type your question' }).fill('Where are you?');
  await assistant.getByRole('button', { name: 'Ask the coaches' }).click();
  await expect(assistant.getByRole('link', { name: /Directions/ })).toHaveAttribute(
    'href',
    /^https:\/\/www\.google\.com\/maps\//,
  );
  await assistant
    .getByRole('group', { name: 'Quick answers' })
    .getByRole('button', { name: /Pricing/ })
    .click();
  await assistant.getByRole('button', { name: 'Get my quote' }).click();
  await expect(assistant.getByRole('button', { name: /At the studio/ })).toBeVisible();
});

test('authenticated owners can enter the workspace and the demo remains separate', async ({
  page,
}) => {
  const email = `entry-coach-${randomUUID()}@example.test`;
  const address = testAddress();
  const db = new PrismaClient();
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address });
  const headers = { Origin: 'http://localhost:3000' };
  try {
    const signup = await page.request.post('/api/auth/sign-up/email', {
      headers,
      data: { name: 'Entry Coach', email, password: 'Local-Integration-Only-12345' },
    });
    expect(signup.ok()).toBe(true);
    await provisionTestAdmin(db, email);
    const setup = await page.request.post('/api/command', {
      headers,
      data: { action: 'onboard', name: 'Entry Coach', role: 'trainee', adult: true },
    });
    expect(setup.ok()).toBe(true);

    await page.goto('/app');
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { name: 'Studio overview', exact: true })).toBeVisible();

    await page.goto('/demo');
    await expect(page).toHaveURL(/\/demo$/);
    await expect(page.getByRole('heading', { name: 'Studio overview', exact: true })).toBeVisible();
  } finally {
    const user = await db.user.findUnique({ where: { email } });
    if (user) {
      await db.auditEvent.deleteMany({ where: { actorId: user.id } });
      await db.rateLimit.deleteMany({ where: { key: { contains: `:${user.id}:` } } });
      await db.user.delete({ where: { id: user.id } });
    }
    await db.rateLimit.deleteMany({ where: { key: { contains: address } } });
    await db.$disconnect();
  }
});

test('member stories, celebrity sessions and squad videos open in the story player', async ({
  page,
}) => {
  await page.goto('/');
  const stories = page.getByRole('list', { name: 'Member stories' });
  await stories.scrollIntoViewIfNeeded();
  await expect(stories.getByRole('listitem')).toHaveCount(10);
  const tile = stories.getByRole('button').first();
  await tile.click();
  const player = page.getByRole('dialog', { name: 'Akshaya' });
  await expect(player).toBeVisible();
  await expect(player.locator('video:not([aria-hidden])')).toHaveAttribute(
    'src',
    '/videos/story-akshaya.mp4',
  );
  // The next clip warms up in the background, and the page's own loops are paused.
  await expect(player.locator('video[aria-hidden="true"]')).toHaveAttribute(
    'src',
    '/videos/story-five-years.mp4',
  );
  expect(
    await page.evaluate(() =>
      [...document.querySelectorAll('main video')].every(
        (video) => (video as HTMLVideoElement).paused,
      ),
    ),
  ).toBe(true);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('dialog', { name: 'Online member' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(tile).toBeFocused();

  await page.getByRole('button', { name: 'Watch the sessions' }).click();
  await expect(page.getByRole('dialog', { name: 'Slay with Sri' })).toBeVisible();
  await page.getByRole('button', { name: 'Close video' }).click();

  const filters = page.getByRole('group', { name: 'Filter squad videos' });
  await filters.getByRole('button', { name: /^Awards/ }).click();
  await expect(page.getByRole('list', { name: 'Squad videos' }).getByRole('listitem')).toHaveCount(
    2,
  );
  // The clips are served with the right type and support seeking.
  const clip = await page.request.get('/videos/award-peter.mp4', {
    headers: { range: 'bytes=0-1023' },
  });
  expect(clip.status()).toBe(206);
  expect(clip.headers()['content-type']).toBe('video/mp4');
});

test('studio admins see anonymous traffic from the public site', async ({ browser, page }) => {
  const email = `traffic-admin-${randomUUID()}@example.test`;
  const address = testAddress();
  const visitorAddress = testAddress();
  const db = new PrismaClient();
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': address });
  const headers = { Origin: 'http://localhost:3000' };
  // A real browser, not a headless one: headless user agents are not counted.
  const visitor = await browser.newContext({
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    extraHTTPHeaders: { 'x-forwarded-for': visitorAddress },
  });
  try {
    const signup = await page.request.post('/api/auth/sign-up/email', {
      headers,
      data: { name: 'Traffic Admin', email, password: 'Local-Integration-Only-12345' },
    });
    expect(signup.ok()).toBe(true);
    const studio = await provisionTestAdmin(db, email, 'Traffic test studio');
    expect(
      (
        await page.request.post('/api/command', {
          headers,
          data: { action: 'onboard', name: 'Traffic Admin', role: 'trainee', adult: true },
        })
      ).ok(),
    ).toBe(true);
    // For this test the studio owns the public site (the oldest active studio does).
    await db.studio.update({
      where: { id: studio.id },
      data: { createdAt: new Date('2000-01-01T00:00:00Z') },
    });

    const site = await visitor.newPage();
    await site.goto('/?utm_source=instagram&utm_campaign=e2e-launch');
    const stories = site.getByRole('list', { name: 'Member stories' });
    await stories.scrollIntoViewIfNeeded();
    await stories.getByRole('button').first().click();
    await expect(site.getByRole('dialog', { name: 'Akshaya' })).toBeVisible();
    await site.keyboard.press('Escape');
    await site.getByRole('button', { name: 'Book a free trial' }).first().click();
    await expect(site.getByRole('dialog', { name: 'Geez Squad assistant' })).toBeVisible();
    await site.close({ runBeforeUnload: true });

    await expect
      .poll(
        async () =>
          (
            await db.siteEvent.groupBy({
              by: ['kind'],
              where: { studioId: studio.id },
            })
          )
            .map((row) => row.kind)
            .sort()
            .join(','),
        { timeout: 15000 },
      )
      .toMatch(/assistant.*section.*video.*view/);
    const rows = await db.siteEvent.findMany({ where: { studioId: studio.id } });
    expect(JSON.stringify(rows)).not.toContain(visitorAddress);
    expect(rows.find((row) => row.kind === 'view')).toMatchObject({
      path: '/',
      source: 'instagram',
      campaign: 'e2e-launch',
      device: 'desktop',
    });

    await page.goto('/app?view=site-traffic');
    await expect(page.getByRole('heading', { name: 'Site traffic', level: 1 })).toBeVisible();
    await expect(page.getByText(/(person|people) on the site now/)).toBeVisible();
    const sources = page.getByRole('table', { name: 'Source' });
    await expect(sources.getByRole('rowheader', { name: 'Instagram' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Campaign' })).toContainText('e2e-launch');
    await expect(
      page.getByRole('table', { name: 'Video plays and how much was watched' }),
    ).toContainText('Akshaya');
    await page.screenshot({ path: test.info().outputPath('site-traffic.png'), fullPage: true });
  } finally {
    await visitor.close();
    const user = await db.user.findUnique({ where: { email } });
    if (user) {
      await db.auditEvent.deleteMany({ where: { actorId: user.id } });
      await db.rateLimit.deleteMany({ where: { key: { contains: `:${user.id}:` } } });
      // Deleting the owner removes the studio and its traffic.
      await db.user.delete({ where: { id: user.id } });
    }
    await db.rateLimit.deleteMany({ where: { key: { contains: address } } });
    await db.$disconnect();
  }
});
