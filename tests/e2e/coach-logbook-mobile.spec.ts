import { PrismaClient } from '@prisma/client';
import { browserCookies, createSignedInFixture } from '../../scripts/a11y-signed-in-fixture.mjs';
import { expect, test, type Locator, type Page } from '@playwright/test';

const VIEWPORTS = [
  { name: 'narrow', width: 320, height: 568 },
  { name: 'phone', width: 390, height: 844 },
  { name: 'landscape', width: 844, height: 390 },
  { name: 'desktop', width: 1440, height: 900 },
] as const;

async function expectNoHorizontalOverflow(locator: Locator, label: string) {
  const { scrollWidth, clientWidth } = await locator.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  }));
  expect(scrollWidth, `${label} overflows horizontally`).toBeLessThanOrEqual(clientWidth + 1);
}

async function expectMinTarget(locator: Locator, label: string, minWidth = 44, minHeight = 44) {
  const box = await locator.boundingBox();
  expect(box, `${label} should be visible`).not.toBeNull();
  expect(box!.width, `${label} width`).toBeGreaterThanOrEqual(minWidth);
  expect(box!.height, `${label} height`).toBeGreaterThanOrEqual(minHeight);
}

async function selectFirstMember(page: Page) {
  const firstMember = page.locator('ul li button[aria-pressed]').first();
  await expect(firstMember).toBeVisible();
  const memberName = (await firstMember.locator('strong').textContent())?.trim() ?? '';
  expect(memberName.length).toBeGreaterThan(0);
  await firstMember.click();
  const selected = page.getByRole('complementary', { name: 'Selected member' });
  await expect(selected).toContainText(memberName);
  return { memberName, selected };
}

test.describe('coach logbook modals on narrow, phone, short landscape, and desktop', () => {
  // Note: the selected-member card (Log session / Food / Mobility / History), MobilityScreen,
  // and History modal are owned by src/components/studio-floor.tsx and studio-floor.module.css.
  // This spec covers the LogSession and MealLog panels owned by coach-logbook.tsx.
  test('Log session keeps 44px controls, sticky footer, and zero overflow across viewports', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo?view=floor');

    const { memberName, selected } = await selectFirstMember(page);
    await selected.getByRole('button', { name: 'Log session' }).click();

    const dialog = page.getByRole('dialog', { name: `Log session · ${memberName}` });
    await expect(dialog).toBeVisible();

    await dialog.getByRole('button', { name: 'Bodyweight squat', exact: true }).click();
    await dialog.getByRole('button', { name: 'Add set' }).click();

    const moreSummary = dialog.locator('summary').filter({ hasText: 'More details' });
    await moreSummary.click();
    await dialog.getByRole('button', { name: 'Energy 4 of 5' }).click();
    await moreSummary.click();
    await expect(moreSummary).toContainText('Energy 4/5');

    const closeBtn = dialog.getByRole('button', { name: 'Close dialog' });
    const removeExercise = dialog.getByRole('button', { name: 'Remove Bodyweight squat' });
    const removeSet = dialog.getByRole('button', { name: 'Remove set 2' });
    const saveBtn = dialog.getByRole('button', { name: 'Save to logbook' });
    const quickChip = dialog
      .getByRole('region', { name: 'Quick add' })
      .getByRole('button', { name: 'Bodyweight squat', exact: true });

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expectNoHorizontalOverflow(dialog, `Log session dialog (${vp.name})`);
      await expect(closeBtn).toBeInViewport({ ratio: 1 });
      await expect(saveBtn).toBeInViewport({ ratio: 1 });
      await expectMinTarget(closeBtn, `Log session close (${vp.name})`);
      await expectMinTarget(removeExercise, `Remove exercise (${vp.name})`);
      await expectMinTarget(removeSet, `Remove set (${vp.name})`);
      await expectMinTarget(moreSummary, `More details (${vp.name})`);
      await expectMinTarget(saveBtn, `Save button (${vp.name})`);

      const chipWrap = await quickChip.evaluate(
        (el) => getComputedStyle(el.parentElement!).flexWrap,
      );
      if (vp.height <= 500) {
        expect(chipWrap, 'Quick-add chips scroll horizontally in short landscape').toBe('nowrap');
      } else {
        expect(chipWrap, `Quick-add chips wrap on ${vp.name}`).toBe('wrap');
      }
      expect((await quickChip.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }

    await closeBtn.click();
    await expect(dialog).toHaveCount(0);
  });

  test('Food log modal uses fixed header, scrollable body, and wraps preview cleanly', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/demo?view=floor');

    const { memberName, selected } = await selectFirstMember(page);
    await selected.getByRole('button', { name: 'Food' }).click();

    const dialog = page.getByRole('dialog', { name: `Food · ${memberName}` });
    await expect(dialog).toBeVisible();

    const closeBtn = dialog.getByRole('button', { name: 'Close dialog' });
    const dayInput = dialog.getByLabel('Day');
    const foodBox = dialog.getByLabel('What did they eat?');
    await foodBox.fill('2 idli, 1 cup sambar, filter coffee');
    const addBtn = dialog.getByRole('button', { name: /^Add to / });
    await expect(addBtn).toBeEnabled();
    await expect(dialog.getByText(/Total ~/)).toBeVisible();

    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expectNoHorizontalOverflow(dialog, `Food dialog (${vp.name})`);
      await expect(closeBtn).toBeInViewport({ ratio: 1 });
      await expectMinTarget(closeBtn, `Food close (${vp.name})`);
      await expectMinTarget(dayInput, `Food day input (${vp.name})`);
      await expectMinTarget(addBtn, `Food save button (${vp.name})`);
    }

    // Confirm modal body owns scrolling rather than letting the dialog scroll the header away.
    const modalContent = dialog.locator('.modal-content');
    const contentOverflow = await modalContent.evaluate((el) => getComputedStyle(el).overflowY);
    expect(contentOverflow).toBe('hidden');

    await closeBtn.click();
    await expect(dialog).toHaveCount(0);
  });
});

test('selected coach actions stay above navigation without a scroll', async ({ page, baseURL }) => {
  test.setTimeout(90000);
  const db = new PrismaClient();
  const fixture = await createSignedInFixture(db, baseURL);
  try {
    await page.context().addCookies(browserCookies(fixture.coach, baseURL));
    for (const { width, height } of VIEWPORTS) {
      await page.setViewportSize({ width, height });
      await page.goto('/app?view=floor');
      const { selected } = await selectFirstMember(page);
      const controls = [/Log session/, /Food/, /Mobility/, /studio history/];
      for (const name of controls) {
        const button = selected.getByRole('button', { name });
        await expect(button).toBeInViewport({ ratio: 1 });
        await expectMinTarget(button, name.source);
        expect(
          await button.evaluate((el) => {
            const { left, top, width, height } = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(left + width / 2, top + height - 2));
          }),
          name.source + ' unobstructed at ' + width,
        ).toBe(true);
      }
      if (width === 390) {
        for (const name of controls) {
          await selected.getByRole('button', { name }).click();
          await expect(page.getByRole('dialog')).toBeVisible();
          await page.keyboard.press('Escape');
          await expect(page.getByRole('dialog')).toHaveCount(0);
        }
      }
    }
  } finally {
    await fixture.cleanup();
    await db.$disconnect();
  }
});
