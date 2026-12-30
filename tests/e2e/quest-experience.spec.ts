import { test, expect } from '@playwright/test';

function currentIstMonth() {
  return new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 7);
}

test('quest page stays usable with zero overflow across phone, short landscape and desktop', async ({
  page,
}) => {
  const viewports = [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
    { width: 1440, height: 900 },
  ];
  for (const size of viewports) {
    await page.setViewportSize(size);
    await page.goto('/quests');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
    const join = page.getByRole('button', { name: 'Join for free' });
    await expect(join).toBeVisible();
    expect((await join.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('button', { name: 'Request coaching' })).toBeVisible();
    await expect(page.getByText(/not an instant appointment/i)).toBeVisible();
  }
});

test('visitor can participate locally, reload with persisted score, and share without leaking URL params', async ({
  page,
}) => {
  const month = currentIstMonth();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(
    `/quests?month=${month}&from=instagram&name=PrivateVisitor&phone=9999999999&preview=1`,
  );

  await expect(page.getByText(/Preview mode/i)).toBeVisible();
  const shareInput = page.getByLabel('Public invite link');
  const shareUrl = await shareInput.inputValue();
  expect(shareUrl).toMatch(new RegExp(`/quests\\?month=${month}&from=referral$`));
  expect(shareUrl).not.toContain('PrivateVisitor');
  expect(shareUrl).not.toContain('9999999999');
  expect(shareUrl).not.toContain('instagram');
  expect(shareUrl).not.toContain('preview');

  const logToday = page.getByRole('button', { name: /Log today’s check-in/ });
  await logToday.click();
  await expect(page.getByRole('button', { name: /Logged today/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Your monthly quest totals')).toContainText('10');

  // Reloading keeps repeat participation locally without creating an account.
  await page.reload();
  await expect(page.getByRole('button', { name: /Logged today/ })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(page.getByLabel('Your monthly quest totals')).toContainText('10');

  // Toggling off restores 0 points.
  await page.getByRole('button', { name: /Logged today/ }).click();
  await expect(page.getByLabel('Your monthly quest totals')).toContainText('0');
});

test('expired quest link hides participation and request controls', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/quests?from=instagram&month=2001-01');
  await expect(page.getByText(/different month/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Join for free' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Request coaching' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Log today’s check-in/ })).toHaveCount(0);
});
