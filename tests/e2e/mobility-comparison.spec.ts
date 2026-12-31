import { expect, test } from '@playwright/test';
for (const width of [390, 1280]) {
  test('member movement breakdown at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/demo?view=profile');
    const panel = page.getByRole('region', { name: 'Movement breakdown' });
    await expect(panel.getByRole('term')).toHaveCount(6);
    await expect(panel.getByRole('definition').first()).toContainText('1 → 2/3');
    await expect(panel.getByText('Same')).toHaveCount(2);
    expect(await panel.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  });
}

test('coach sees referral guidance as soon as a test hurts', async ({ page }) => {
  await page.goto('/demo?view=floor');
  await page.locator('ul li button[aria-pressed]').first().click();
  await page.getByRole('button', { name: 'Mobility', exact: true }).first().click();
  const squat = page.getByRole('radiogroup', { name: 'Deep squat' });
  await squat.getByRole('radio', { name: /Pain/ }).click();
  const referral = page.getByText(/Stop any painful movement/);
  await expect(referral).toBeVisible();
  await squat.getByRole('radio', { name: /Full depth/ }).click();
  await expect(referral).toBeHidden();
});
