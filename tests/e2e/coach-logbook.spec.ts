import { expect, test } from '@playwright/test';

test('phone logbook shows member search first and keeps the front desk available', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo?view=floor');
  const desk = page.locator('summary').filter({ hasText: 'Front desk' });
  const search = page.getByRole('searchbox', { name: 'Search members', exact: true });
  const kiosk = page.getByRole('button', { name: 'Show on the front desk' });
  await expect(search).toBeInViewport({ ratio: 1 });
  await expect(kiosk).toBeHidden();
  for (const control of [search, desk]) {
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await search.fill('no-such-member');
  await expect(page.getByText('No matching members. Try another name.')).toBeVisible();
  await desk.press('Enter');
  await kiosk.click();
  const dialog = page.getByRole('dialog', { name: 'Front-desk visit code' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await desk.click();
  await expect(kiosk).toBeHidden();
  await expect(search).toHaveValue('no-such-member');
});

test('a coach can defer a guest and resume without inventing a retry', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo?view=floor');
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await press('Coach a quest');
  await press('5 guests');
  const dialog = page.getByRole('dialog', { name: 'Coach a quest' });
  const guest = dialog.getByRole('group', { name: 'Guest 1' });
  const mark = (name: string) => guest.getByRole('button', { name, exact: true }).click();
  await mark('Mark observed');
  await mark('Mark tip given');
  await mark('Defer');
  await expect(dialog.getByRole('status')).toContainText('0 of 5 retries seen · 1 deferred');
  await expect(dialog.getByRole('status')).toContainText('Guest 2');
  await page.keyboard.press('Escape');
  await press('Resume quest');
  await mark('Resume');
  await mark('Mark retry seen');
  await expect(dialog.getByRole('status')).toContainText('1 of 5 retries seen · 0 deferred');
  await mark('Undo');
  await expect(dialog.getByRole('status')).toContainText('0 of 5 retries seen');
  await press('End group');
  await press('Clear checklist');
  await expect(dialog.getByText('How many guests are here?')).toBeVisible();
});

test('coach selects a member, uses quick add, and opens optional details on demand', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo?view=floor');

  const firstMember = page.locator('ul li button[aria-pressed]').first();
  await expect(firstMember).toBeVisible();
  expect((await firstMember.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  const memberName = (await firstMember.locator('strong').textContent())?.trim() ?? '';
  expect(memberName.length).toBeGreaterThan(0);

  // Search narrows the list and Enter selects a single match.
  const search = page.getByRole('searchbox', { name: 'Search members', exact: true });
  await search.fill(memberName);
  await search.press('Enter');

  const selected = page.getByRole('complementary', { name: 'Selected member' });
  await expect(selected).toBeVisible();
  await expect(selected).toContainText(memberName);

  const logBtn = selected.getByRole('button', { name: 'Log session' });
  const foodBtn = selected.getByRole('button', { name: 'Food' });
  const mobilityBtn = selected.getByRole('button', { name: 'Mobility' });
  for (const control of [logBtn, foodBtn, mobilityBtn]) {
    await expect(control).toBeVisible();
    expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  // Open Log session: quick-add is ready and advanced fields start collapsed.
  await logBtn.click();
  const dialog = page.getByRole('dialog', { name: `Log session · ${memberName}` });
  await expect(dialog).toBeVisible();

  const moreSummary = dialog.locator('summary').filter({ hasText: 'More details' });
  const bodyWeightInput = dialog.getByRole('textbox', { name: 'Body weight' });
  await expect(moreSummary).toBeVisible();
  await expect(bodyWeightInput).toBeHidden();

  const quickSquat = dialog.getByRole('button', { name: 'Bodyweight squat', exact: true });
  const quickPlank = dialog.getByRole('button', { name: 'Plank', exact: true });
  await quickSquat.click();
  await quickPlank.click();
  await expect(dialog.getByText('Set 1')).toHaveCount(2);

  // Expand optional details on demand.
  await moreSummary.click();
  await expect(bodyWeightInput).toBeVisible();
  await expect(dialog.getByLabel('Coach note')).toBeVisible();
  await dialog.getByRole('button', { name: 'Energy 4 of 5' }).click();
  await moreSummary.click();
  await expect(moreSummary).toContainText('Energy 4/5');

  // Primary save action is enabled and completes in demo mode.
  const saveBtn = dialog.getByRole('button', { name: 'Save to logbook' });
  for (const [width, height] of [
    [390, 844],
    [844, 390],
    [1440, 900],
  ]) {
    await page.setViewportSize({ width, height });
    await expect(saveBtn).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  }
  await expect(saveBtn).toBeEnabled();
  await saveBtn.click();
  await expect(dialog).toHaveCount(0);
});
test('coach a quest shows clear next action and completion state', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo?view=floor');
  const press = (name: string) => page.getByRole('button', { name, exact: true }).click();
  await press('Coach a quest');
  await press('1 guest');
  const dialog = page.getByRole('dialog', { name: 'Coach a quest' });
  await expect(dialog.getByRole('status')).toContainText('Next up • Guest 1: Mark observed');
  await expect(dialog.locator('[data-next]')).toContainText('Next');
  await dialog.getByRole('button', { name: 'Mark observed', exact: true }).click();
  await dialog.getByRole('button', { name: 'Mark tip given', exact: true }).click();
  await dialog.getByRole('button', { name: 'Mark retry seen', exact: true }).click();
  await expect(dialog.getByRole('status')).toContainText('Retry seen · group complete');
  await expect(dialog.getByRole('status')).toContainText(
    'Agree on a return date with each interested guest.',
  );
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
});
