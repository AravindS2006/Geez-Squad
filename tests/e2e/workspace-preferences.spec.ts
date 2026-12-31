import { test, expect } from '@playwright/test';
test('public and workspace preferences are independent', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('[data-landing-theme]')).toHaveAttribute('data-landing-theme', 'dark');
  await page.getByRole('button', { name: 'Switch to the white theme' }).click();
  await page.reload();
  await expect(page.locator('[data-landing-theme]')).toHaveAttribute('data-landing-theme', 'light');
  await page.goto('/demo');
  await page.getByRole('button', { name: 'Use dark theme' }).click();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Use light theme' })).toBeVisible();
});
