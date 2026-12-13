import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

test('the public campaign keeps Fitness Check visible and opens the studio film on demand', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  const scan = page.getByRole('banner').getByRole('link', { name: 'Free fitness check' });
  for (const width of [1440, 1061, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(scan).toBeInViewport({ ratio: 1 });
    await expect(scan).toHaveAttribute('href', '/scan');
    for (const selector of ['header', '#programs', '#coaches', '#plans']) {
      const overflow = await page
        .locator(selector)
        .first()
        .evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow, selector + ' at ' + width).toBeLessThanOrEqual(1);
    }
  }
  const film = page.getByRole('button', { name: /Watch the squad/i }).first();
  await film.click();
  await expect(page.getByRole('dialog').locator('video:not([aria-hidden])')).toHaveAttribute(
    'src',
    /\.mp4/,
  );
  await page.keyboard.press('Escape');
  await expect(film).toBeFocused();
  await scan.click();
  await expect(page).toHaveURL(/\/scan$/);
});

test('trial dialogs keep readable text in both page themes', async ({ page }) => {
  test.setTimeout(90000);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark')
      await page.getByRole('button', { name: 'Switch to the dark theme' }).click();
    await expect(page.locator('[data-landing-theme]')).toHaveAttribute('data-landing-theme', theme);
    for (const name of [
      'Free trial',
      'Start a free trial',
      'Try a session',
      'Request a studio visit',
      'Book a free trial',
    ]) {
      const trigger = page.getByRole('button', { name, exact: true });
      await trigger.click();
      const dialog = page.getByRole('dialog', { name: 'Request a free trial' });
      await expect(dialog).toBeVisible();
      await dialog.getByLabel('Your name').fill('Asha');
      await dialog.getByLabel('Mobile number').fill('9999999999');
      await dialog.getByLabel('Live online').check();
      await dialog.getByRole('checkbox').check();
      await dialog.getByRole('button', { name: 'Send trial request' }).click();
      await expect(dialog.getByRole('alert')).toContainText('10-digit');
      const result = await new AxeBuilder({ page })
        .include('dialog[open]')
        .withRules(['color-contrast'])
        .analyze();
      expect(
        result.violations.map((v) => v.nodes.map((n) => n.target)),
        theme + ' ' + name,
      ).toEqual([]);
      await page.keyboard.press('Escape');
      await expect(trigger).toBeFocused();
    }
  }
});
