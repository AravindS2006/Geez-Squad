import { test, expect } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });

test('coach profiles keep the close control legible above the photo and while scrolling', async ({
  page,
}) => {
  await page.goto('/coaches');
  const first = page.getByRole('button', { name: /Open profile$/ }).first();
  for (const theme of ['white', 'dark']) {
    const toggle = page.getByRole('button', { name: 'Switch to the ' + theme + ' theme' });
    if (await toggle.isVisible()) await toggle.click();
    await first.click();
    const panel = page.getByRole('dialog');
    const close = panel.getByRole('button', { name: 'Close', exact: true });
    await expect(close).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(close).toHaveCSS('background-color', 'rgb(17, 17, 17)');
    const photo = await panel.getByRole('img').first().boundingBox();
    const name = await panel.getByRole('heading').boundingBox();
    expect(name!.y).toBeGreaterThanOrEqual(photo!.y + photo!.height - 1);
    await panel.getByRole('button', { name: /Train with/ }).scrollIntoViewIfNeeded();
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();
    await expect(panel).toHaveCount(0);
    await expect(first).toBeFocused();
  }
});
test('mobile visitors can browse all programs and coaching plans', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Programs', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-motion', /full|lite/);
  await expect(page.locator('#method')).toHaveCount(0);
  for (const kind of ['programs', 'plans']) {
    const section = page.locator('#' + kind);
    await section.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    const cards = section.locator('ol > li');
    const count = await cards.count();
    expect(count).toBeGreaterThan(1);
    for (let i = 0; i < count; i++) {
      await section.getByRole('button', { name: 'Next ' + kind }).click();
      await expect(cards.nth((i + 1) % count).getByRole('button')).toBeInViewport({ ratio: 0.95 });
    }
    await section.getByRole('button', { name: 'Previous ' + kind }).click();
    await expect(cards.last().getByRole('button')).toBeInViewport({ ratio: 0.95 });
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
