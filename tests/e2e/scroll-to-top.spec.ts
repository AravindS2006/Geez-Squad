import { test, expect, type Page } from '@playwright/test';

const backToTop = (page: Page) => page.getByRole('button', { name: 'Back to top' });

test.beforeEach(async ({ page }) => {
  // The assistant's once-per-session greeting would make the button step aside mid-test.
  await page.addInitScript(() => sessionStorage.setItem('geez-assistant-nudge:v1', 'yes'));
});

test('back to top appears after the first screen and returns keyboard users to the start', async ({
  page,
}) => {
  await page.goto('/');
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
