import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const PUBLIC_ROUTES = [
  { path: '/', label: 'Home' },
  { path: '/quests', label: 'Quests' },
  { path: '/explore', label: 'Explore' },
  { path: '/explore?view=stories', label: 'Member stories' },
  { path: '/coaches', label: 'Coaches' },
  { path: '/scan', label: 'Scan' },
] as const;

const MOBILE_VIEWPORTS = [
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
] as const;

test('all public routes share one accessible mobile route chooser without overflow', async ({
  page,
}) => {
  // Eighteen route/viewport combinations plus an axe scan in one browser.
  test.setTimeout(180_000);
  for (const route of PUBLIC_ROUTES) {
    for (const vp of MOBILE_VIEWPORTS) {
      await page.setViewportSize(vp);
      await page.goto(route.path);

      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        vp.width,
      );

      const header = page.locator('header').first();
      await expect(header).toBeVisible();
      const brand = header.getByRole('link', { name: 'Geez Squad home' });
      const themeToggle = header.getByRole('button', { name: /Switch to the (dark|white) theme/ });
      const login = header.getByRole('link', { name: 'Member login' });
      const menuButton = header.getByRole('button', { name: 'Open navigation menu' });

      for (const control of [brand, themeToggle, login, menuButton]) {
        await expect(control).toBeVisible();
        await expect(control).toBeInViewport({ ratio: 1 });
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      if (vp.width >= 720) {
        const trial = header.getByRole('button', { name: 'Free trial' });
        await expect(trial).toBeVisible();
        expect((await trial.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      }

      await menuButton.click();
      const drawer = page.getByRole('dialog', { name: 'Explore Geez Squad' });
      await expect(drawer).toBeVisible();

      const pagesNav = drawer.getByRole('navigation', { name: 'Public pages' });
      for (const target of PUBLIC_ROUTES) {
        const link = pagesNav.getByRole('link', { name: new RegExp(`^${target.label}`) });
        await expect(link).toHaveAttribute('href', target.path);
        if (target.path === route.path) {
          await expect(link).toHaveAttribute('aria-current', 'page');
        } else {
          await expect(link).not.toHaveAttribute('aria-current');
        }
      }

      const toolsNav = drawer.getByRole('navigation', { name: 'Public tools and studio' });
      for (const toolName of [
        'Fitness Lab',
        'Programs',
        'Plans',
        'Free fitness check',
        'Visit the studio',
        'Phone companion',
      ]) {
        await expect(toolsNav.getByRole('link', { name: toolName, exact: true })).toBeAttached();
      }

      await expect(drawer.getByRole('button', { name: 'Free trial' })).toBeAttached();
      await expect(drawer.getByRole('link', { name: 'Member login' })).toBeAttached();

      if (route.path === '/' && vp.width === 390 && vp.height === 844) {
        expect(
          (
            await new AxeBuilder({ page })
              .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
              .analyze()
          ).violations,
        ).toEqual([]);
      }

      await page.keyboard.press('Escape');
      await expect(drawer).toHaveCount(0);
      await expect(menuButton).toBeFocused();
    }
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  const drawer = page.getByRole('dialog', { name: 'Explore Geez Squad' });
  await drawer.getByRole('link', { name: /^Scan/ }).click();
  await expect(page).toHaveURL(/\/scan$/);
  await expect(drawer).toHaveCount(0);
});

test('the phone menu leads to a verified APK or the release list', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Open navigation menu' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Phone companion' }).click();
  await expect(page).toHaveURL(/\/companion$/);
  await expect(page.getByRole('heading', { name: 'From phone to dashboard' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: /Download Android APK|Check GitHub releases/ }),
  ).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\/AravindS2006\/Geez-Squad\/releases(\/download\/android-v[\w.-]+\/Geez-Squad\.apk)?$/,
  );
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test('desktop header exposes all six routes, preserves theme choice, and /explore switches views', async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const route of PUBLIC_ROUTES) {
    await page.goto(route.path);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      1440,
    );
    const nav = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(nav).toBeVisible();
    await expect(page.getByRole('button', { name: 'Open navigation menu' })).toBeHidden();
    for (const target of PUBLIC_ROUTES) {
      const link = nav.getByRole('link', { name: target.label, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toHaveAttribute('href', target.path);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      if (target.path === route.path) {
        await expect(link).toHaveAttribute('aria-current', 'page');
      } else {
        await expect(link).not.toHaveAttribute('aria-current');
      }
    }
    const header = page.locator('header').first();
    await expect(header.getByRole('button', { name: 'Free trial' })).toBeVisible();
    await expect(header.getByRole('link', { name: 'Member login' })).toBeVisible();
  }

  await page.goto('/');
  await page.getByRole('button', { name: 'Switch to the white theme' }).click();
  await page.goto('/coaches');
  await expect(page.getByRole('button', { name: 'Switch to the dark theme' })).toBeVisible();
  await page.getByRole('button', { name: 'Switch to the dark theme' }).click();

  for (const vp of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto('/explore');
    const subNav = page.getByRole('navigation', { name: 'Explore sections' });
    await expect(subNav).toBeVisible();
    await expect(subNav.getByRole('link', { name: 'Coaching', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await subNav.getByRole('link', { name: 'Member stories', exact: true }).click();
    await expect(page).toHaveURL(/\/explore\?view=stories$/);
    await expect(subNav.getByRole('link', { name: 'Member stories', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await subNav.getByRole('link', { name: 'Fitness Lab', exact: true }).click();
    await expect(page).toHaveURL(/\/explore\?view=lab$/);
    await expect(subNav.getByRole('link', { name: 'Fitness Lab', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
  }
});

test('landing exposes trial, quest, tools and honest confirmation copy with legacy anchors intact', async ({
  page,
}) => {
  for (const vp of [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 568, height: 320 },
    { width: 844, height: 390 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto('/');
    for (const control of [
      page.getByRole('button', { name: 'Request a free trial' }),
      page.getByRole('link', { name: 'Try a free quest' }),
    ]) {
      await expect(control).toBeInViewport({ ratio: 1 });
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const shortcuts = page.getByRole('navigation', { name: 'Direct shortcuts' });
    await expect(shortcuts).toBeVisible();
    for (const shortcut of [
      { label: 'Fitness Lab', href: '/explore?view=lab' },
      { label: 'Fitness Check', href: '/scan' },
      { label: 'Member Stories', href: '/explore?view=stories' },
    ]) {
      const link = shortcuts.getByRole('link', { name: shortcut.label, exact: true });
      await expect(link).toBeVisible();
      await expect(link).toBeInViewport({ ratio: 1 });
      await expect(link).toHaveAttribute('href', shortcut.href);
      expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      vp.width,
    );
  }

  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(
    await page
      .locator('video')
      .evaluateAll((nodes) =>
        nodes.every((node) => node instanceof HTMLVideoElement && node.muted),
      ),
  ).toBe(true);
  await expect(page.locator('main')).toContainText(/confirms your time/i);
  await expect(page.locator('main')).toContainText(/pending until confirmed/i);

  for (const href of [
    '/scan',
    '/explore?view=lab',
    '/explore?view=stories',
    '/explore',
    '/coaches',
    '/quests',
  ]) {
    await expect(page.locator(`main a[href="${href}"]`).first()).toBeVisible();
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  const menuButton = page.getByRole('button', { name: 'Open navigation menu' });
  await menuButton.click();
  await page
    .getByRole('dialog', { name: 'Explore Geez Squad' })
    .getByRole('button', { name: 'Free trial' })
    .click();
  await expect(page.getByRole('dialog', { name: 'Request a free trial' })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(menuButton).toBeFocused();

  for (const [hash, target] of [
    ['/#challenges', /\/quests$/],
    ['/#coaches', /\/coaches$/],
    ['/#lab', /\/explore\?view=lab#lab$/],
    ['/#scan', /\/explore\?view=lab#scan$/],
    ['/#programs', /\/explore#programs$/],
  ] as const) {
    // LegacySections can replace the document before the home page finishes loading.
    await page.goto(hash, { waitUntil: 'commit' });
    await expect(page).toHaveURL(target);
    await page.waitForLoadState('load');
  }

  await page.goto('/');
  for (const vp of [
    { width: 390, height: 844 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(vp);
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
  }
  await page.getByRole('button', { name: 'Switch to the white theme' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    (
      await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
    ).violations,
  ).toEqual([]);
});
test('home opens portrait reels and keeps previews muted outside the player', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.locator('video')).toHaveCount(0);
  for (const title of [/Watch Akshaya/, /Play Deepa Balu/, /Play Divya Ganesan/, /Play Akshaya/]) {
    const button = page.getByRole('button', { name: title });
    const bounds = (await button.boundingBox())!;
    expect(bounds.height).toBeGreaterThan(bounds.width * 1.4);
    await button.click();
    const player = page.getByRole('dialog');
    await expect(player.locator('video').first()).toBeVisible();
    await player.getByRole('button', { name: 'Close video' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(
      await page
        .locator('video')
        .evaluateAll((nodes) =>
          nodes.every((node) => node instanceof HTMLVideoElement && node.muted),
        ),
    ).toBe(true);
  }
});
