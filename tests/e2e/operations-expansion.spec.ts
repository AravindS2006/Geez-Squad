import { test, expect } from '@playwright/test';

test('weekly meal selection stays editable before logging', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo?view=nutrition');
  await page.getByText('Weekly meal plan', { exact: true }).click();
  await page.getByLabel('Breakfast suggestions').selectOption({ label: '2 idli, 1 cup sambar' });
  await page.getByRole('button', { name: 'Save weekly plan' }).click();
  await expect(page.getByRole('button', { name: 'Save weekly plan' })).toBeDisabled();
  await page.getByRole('button', { name: 'Review in journal' }).click();
  await expect(page.locator('#journal-entry-description')).toHaveValue('2 idli, 1 cup sambar');
  await expect(page.locator('#journal-entry-description')).toBeFocused();
});

test('changing a membership preview resets consent', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/demo?view=members');
  await page
    .getByRole('button', { name: /^View / })
    .first()
    .click();
  const modal = page.getByRole('dialog');
  await modal.getByText('Change membership', { exact: true }).click();
  await modal.getByRole('checkbox').check();
  const apply = modal.getByRole('button', { name: 'Apply change' });
  await expect(apply).toBeEnabled();
  await modal.getByLabel('Days to freeze').fill('4');
  await expect(apply).toBeDisabled();
  await modal.getByRole('checkbox').check();
  await apply.click();
  await expect(modal.getByText('upcoming', { exact: true })).toBeVisible();
});

test('public exercise search and lessons work on a narrow screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/explore?view=lab');
  const lab = page.getByRole('tablist', { name: 'Fitness Lab tools' });
  await lab.getByRole('tab', { name: /Exercises/ }).click();
  await page.getByLabel('Exercise, muscle or equipment').fill('ankle rocks');
  const panel = page.locator('#lab-panel-guide');
  await panel.locator('summary').click();
  await expect(panel.getByText('Seated heel raises')).toBeVisible();
  await lab.getByRole('tab', { name: /Learn/ }).click();
  await page.getByRole('button', { name: 'Stop and seek professional advice' }).click();
  await expect(page.getByText('1 of 6 correct this visit')).toBeVisible();
});
