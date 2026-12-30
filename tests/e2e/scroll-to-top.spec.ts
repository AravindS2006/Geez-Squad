import { test, expect, type Page } from '@playwright/test';

const backToTop = (page: Page) => page.getByRole('button', { name: 'Back to top' });

// The assistant's once-per-session greeting moves the button up mid-test; only the greeting
// test below keeps it.
const skipGreeting = (page: Page) =>
  page.addInitScript(() => sessionStorage.setItem('geez-assistant-nudge:v1', 'yes'));

test('back to top appears after the first screen and returns keyboard users to the start', async ({
  page,
}) => {
  await skipGreeting(page);
  await page.goto('/explore?view=stories');
  const button = backToTop(page);
  await expect(button).toBeHidden();

  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3));
  await expect(button).toBeVisible();
  await expect(button).toHaveCSS('transform', 'none');
  // It stacks above the "Ask Geez" launcher instead of covering it.
  const own = await button.boundingBox();
  const launcher = await page.locator('[data-assistant-launcher]').boundingBox();
  expect(own!.y + own!.height).toBeLessThanOrEqual(launcher!.y);
  expect(own!.width).toBeGreaterThanOrEqual(44);

  await button.focus();
  await page.keyboard.press('Enter');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await expect(button).toBeHidden();
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();

  // It steps aside while the assistant dialog is open.
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3));
  await expect(button).toBeVisible();
  await page.locator('[data-assistant-launcher]').click();
  await expect(page.getByRole('dialog', { name: 'Geez Squad assistant' })).toBeVisible();
  await expect(button).toBeHidden();
});

test('back to top stays visible above the assistant greeting and settles back after it', async ({
  page,
}) => {
  await page.goto('/explore?view=stories');
  await page.evaluate(() => window.scrollTo(0, window.innerHeight * 3));
  const button = backToTop(page);
  const launcher = page.locator('[data-assistant-launcher]');
  await expect(button).toBeVisible();

  // The greeting appears 6s after load and stacks above the launcher.
  const greeting = page.getByRole('status').filter({ hasText: 'Free trial this week?' });
  await expect(greeting).toBeVisible({ timeout: 12_000 });
  await expect(button).toBeVisible();
  await expect
    .poll(async () => {
      const own = await button.boundingBox();
      const bubble = await greeting.boundingBox();
      return Math.round(bubble!.y - (own!.y + own!.height));
    })
    .toBe(12);

  await page.getByRole('button', { name: 'Hide the assistant greeting' }).click();
  // The button glides down under the pointer; move it off so the hover lift doesn't count.
  await page.mouse.move(0, 0);
  await expect(greeting).toBeHidden();
  await expect(button).toBeVisible();
  await expect
    .poll(async () => {
      const own = await button.boundingBox();
      const pill = await launcher.boundingBox();
      return Math.round(pill!.y - (own!.y + own!.height));
    })
    .toBe(12);
});

test('on phones back to top clears the workspace quick-access bar', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo');
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const button = backToTop(page);
  await expect(button).toBeVisible();
  await expect(button).toHaveCSS('transform', 'none');
  const own = await button.boundingBox();
  const bar = await page.getByRole('navigation', { name: 'Quick access' }).boundingBox();
  expect(own!.y + own!.height).toBeLessThanOrEqual(bar!.y);
});

test('the hero limits simultaneous previews and stops decoding offscreen', async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem('geez-motion', 'full'));
  await page.goto('/explore?view=stories');
  const playing = () =>
    page
      .locator('video[data-decor]')
      .evaluateAll((clips) => clips.filter((clip) => !(clip as HTMLVideoElement).paused).length);
  await expect.poll(playing).toBeGreaterThan(0);
  expect(await playing()).toBeLessThanOrEqual(3);
  await page.evaluate(() => window.scrollTo({ top: innerHeight * 3, behavior: 'instant' }));
  await expect.poll(playing).toBe(0);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await expect.poll(playing).toBeGreaterThan(0);
});
