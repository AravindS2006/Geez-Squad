import { provisionTestAdmin } from './support/admin';
import { grantStudioTerm } from './support/membership';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import { addPoseFixture, moveThroughAngles } from './support/pose-fixture';

test.use({
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

process.loadEnvFile('.env');

test('a trainee can switch between the three coach views without replacing workout tracking', async ({
  page,
  browser,
}) => {
  // Five viewport sizes, every floating position, node preservation, and two axe scans.
  test.setTimeout(90000);
  const fixtureId = randomUUID();
  const coachEmail = `coach-layout-${fixtureId}@example.test`;
  const traineeEmail = `trainee-layout-${fixtureId}@example.test`;
  const address = () =>
    `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`;
  const coachAddress = address();
  const traineeAddress = address();
  const coach = await browser.newContext({
    extraHTTPHeaders: { 'x-forwarded-for': coachAddress },
  });
  const db = new PrismaClient();
  const origin = 'http://localhost:3000';
  const headers = { Origin: origin };
  await page.context().setExtraHTTPHeaders({ 'x-forwarded-for': traineeAddress });
  try {
    for (const [request, name, email, role] of [
      [coach.request, 'Layout Coach', coachEmail, 'coach'],
      [page.request, 'Layout Trainee', traineeEmail, 'trainee'],
    ] as const) {
      const signup = await request.post(`${origin}/api/auth/sign-up/email`, {
        headers,
        data: { name, email, password: 'Local-Integration-Only-12345' },
      });
      expect(signup.ok()).toBe(true);
      if (role === 'coach') await provisionTestAdmin(db, email);
      const setup = await request.post(`${origin}/api/command`, {
        headers,
        data: { action: 'onboard', name, role: 'trainee', adult: true },
      });
      expect(setup.ok()).toBe(true);
    }
    const invite = await coach.request.post(`${origin}/api/command`, {
      headers,
      data: { action: 'invite', email: traineeEmail },
    });
    expect(invite.ok()).toBe(true);
    const accepted = await page.request.post('/api/command', {
      headers,
      data: { action: 'acceptInvite', code: (await invite.json()).code },
    });
    expect(accepted.ok()).toBe(true);
    const trainee = await db.user.findUniqueOrThrow({ where: { email: traineeEmail } });
    await grantStudioTerm(db, traineeEmail);
    const created = await coach.request.post(`${origin}/api/command`, {
      headers,
      data: {
        action: 'createClass',
        title: 'Adjustable coach video',
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        duration: 30,
        capacity: 2,
        participantIds: [trainee.id],
      },
    });
    expect(created.ok()).toBe(true);
    const session = await created.json();
    const started = await coach.request.post(`${origin}/api/command`, {
      headers,
      data: { action: 'classControl', id: session.id, control: 'start' },
    });
    expect(started.ok()).toBe(true);
    await addPoseFixture(page);
    await page.goto(`/studio/${session.id}`);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    // Live rooms hide the pose badge from trainees; wait on the analyzer's tracking state.
    await expect(page.locator('.camera-analyzer[data-pose-tracked="true"]')).toBeVisible();

    const size = page.locator('select[aria-label="Coach view"]');
    const coachTile = page.locator('.coach-stage');
    const feed = page.locator('#coach-video-feed');
    const analyzer = page.locator('.camera-analyzer');
    await expect(size).toHaveValue('medium');
    await expect(size).toBeVisible();
    // Only the three coach views are offered; there are no separate enlarge or minimize controls.
    expect(await size.locator('option').allTextContents()).toEqual([
      'Picture in picture',
      'Coach and me',
      'Full coach view',
    ]);
    await expect(
      page.getByRole('button', { name: /(Enlarge|Minimize|Restore) coach video/ }),
    ).toHaveCount(0);
    await expect(analyzer).toBeVisible();
    // Layout changes must preserve the same camera and feed nodes, rather than remounting them.
    await analyzer.evaluate((node, id) => node.setAttribute('data-layout-fixture', id), fixtureId);
    await feed.evaluate((node, id) => node.setAttribute('data-layout-fixture', id), fixtureId);

    // On phones the floating tile hides its controls until it is tapped.
    async function showCoachControls() {
      const hidden = await page
        .locator('.coach-video-toolbar')
        .evaluate((node) => getComputedStyle(node).pointerEvents === 'none');
      if (hidden) await feed.click();
    }
    async function changeSize(value: string) {
      if ((await size.inputValue()) === value) return;
      if ((await size.inputValue()) === 'small') await showCoachControls();
      await size.selectOption(value);
      await expect(size).toHaveValue(value);
    }

    async function expectInsideCamera() {
      const camera = await page.locator('.camera-view').boundingBox();
      const tile = await coachTile.boundingBox();
      expect(tile).not.toBeNull();
      expect(camera).not.toBeNull();
      expect(tile!.x).toBeGreaterThanOrEqual(camera!.x);
      expect(tile!.y).toBeGreaterThanOrEqual(camera!.y);
      expect(tile!.x + tile!.width).toBeLessThanOrEqual(camera!.x + camera!.width);
      expect(tile!.y + tile!.height).toBeLessThanOrEqual(camera!.y + camera!.height);
    }

    async function expectCameraOverlaysAligned() {
      const camera = (await page.locator('.camera-view').boundingBox())!;
      const video = (await page.locator('.camera-video').boundingBox())!;
      const canvas = (await page.locator('.pose-canvas').boundingBox())!;
      expect(video).toEqual(canvas);
      // Full coach view hides the set label in its compact card.
      const label = page.locator('.analyzer-progress > div:first-child > strong');
      if (await label.isVisible()) {
        const progress = (await page.locator('.analyzer-progress').boundingBox())!;
        const labelBox = (await label.boundingBox())!;
        const inset = await page
          .locator('.analyzer-progress')
          .evaluate((node) => parseFloat(getComputedStyle(node).paddingLeft));
        expect(Math.abs(progress.x + inset - labelBox.x)).toBeLessThanOrEqual(1);
      }
      const overlays = [
        '.tracking-badge',
        '.analyzer-hud',
        '.camera-bottom > span:first-child',
        '.camera-bottom > span:last-child',
        '.coach-stage',
      ];
      const boxes: { selector: string; x: number; y: number; width: number; height: number }[] = [];
      for (const selector of overlays) {
        const node = page.locator(selector).first();
        if (!(await node.isVisible())) continue;
        const box = (await node.boundingBox())!;
        if (
          selector === '.coach-stage' &&
          !(await page
            .locator('.trainee-video-layout')
            .evaluate(
              (node) =>
                node.classList.contains('coach-video-small') ||
                node.classList.contains('coach-video-minimized'),
            ))
        )
          continue;
        expect(box.x, selector).toBeGreaterThanOrEqual(camera.x);
        expect(box.y, selector).toBeGreaterThanOrEqual(camera.y);
        expect(box.x + box.width, selector).toBeLessThanOrEqual(camera.x + camera.width);
        expect(box.y + box.height, selector).toBeLessThanOrEqual(camera.y + camera.height);
        boxes.push({ selector, ...box });
      }
      for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
          const a = boxes[i],
            b = boxes[j];
          const overlap =
            Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
            Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);
          expect(
            overlap,
            `${a.selector} ${JSON.stringify(a)} overlaps ${b.selector} ${JSON.stringify(b)} at ${JSON.stringify(page.viewportSize())} ${await page.locator('.trainee-video-layout').getAttribute('class')} ${await page.locator('.trainee-video-layout').getAttribute('data-coach-position')}`,
          ).toBe(false);
        }
      for (const selector of [
        '.camera-view',
        '.pose-canvas',
        '.camera-bottom',
        '.analyzer-topbar',
        '.coach-stage',
        '.coach-video-toolbar',
        '.meeting-tile-name',
      ]) {
        const styles = await page
          .locator(selector)
          .first()
          .evaluate((node) => ({
            image: getComputedStyle(node).backgroundImage,
            shadow: getComputedStyle(node).boxShadow,
          }));
        expect(styles, selector).toEqual({ image: 'none', shadow: 'none' });
      }
    }

    for (const viewport of [
      { width: 320, height: 568 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
      { width: 1440, height: 900 },
      { width: 3840, height: 2160 },
    ]) {
      await page.setViewportSize(viewport);
      let previousSize = 0;
      for (const value of ['small', 'medium', 'large']) {
        await changeSize(value);
        await expect(page.locator('.trainee-video-layout')).toHaveClass(
          new RegExp(`coach-video-${value}`),
        );
        const box = await coachTile.boundingBox();
        expect(box).not.toBeNull();
        const dimension = viewport.width <= 600 ? box!.height : box!.width;
        expect(dimension, `${value} changes the coach tile at ${viewport.width}px`).toBeGreaterThan(
          previousSize,
        );
        previousSize = dimension;
        if (value === 'small') {
          // Phones use a wider-than-tall tile so less of the trainee's camera is covered.
          if (viewport.width <= 760) {
            expect(box!.height / box!.width).toBeGreaterThan(0.7);
            expect(box!.height / box!.width).toBeLessThan(0.8);
          } else expect(Math.abs(box!.width - box!.height)).toBeLessThanOrEqual(1);
          expect(box!.width).toBeGreaterThanOrEqual(104);
          expect(box!.width).toBeLessThanOrEqual(
            viewport.width <= 600 ? 144 : viewport.width <= 950 ? 128 : 184,
          );
          await expectInsideCamera();
          for (const position of ['top-left', 'bottom-left', 'bottom-right', 'top-right']) {
            await page.getByRole('button', { name: 'More options', exact: true }).click();
            await page.getByLabel('Floating video position').selectOption(position);
            await page.getByRole('button', { name: 'Close panel' }).click();
            await expect(page.locator('.trainee-video-layout')).toHaveAttribute(
              'data-coach-position',
              position,
            );
            await expectInsideCamera();
            await expectCameraOverlaysAligned();
            await expect(analyzer).toHaveAttribute('data-layout-fixture', fixtureId);
          }
        }
        expect(box!.x).toBeGreaterThanOrEqual(-1);
        expect(box!.y).toBeGreaterThanOrEqual(-1);
        expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
        expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
        await expect(analyzer).toHaveAttribute('data-layout-fixture', fixtureId);
        await expect(feed).toHaveAttribute('data-layout-fixture', fixtureId);
        await expectCameraOverlaysAligned();
        if (viewport.width === 1440 || (viewport.width === 3840 && value === 'small')) {
          await mkdir('docs/screenshots', { recursive: true });
          await page.screenshot({
            path: `docs/screenshots/trainee-${viewport.width}-${value}.png`,
          });
        }
        expect(
          await page.evaluate(
            () =>
              document.documentElement.scrollWidth <= window.innerWidth &&
              document.documentElement.scrollHeight <= window.innerHeight,
          ),
        ).toBe(true);
      }
      // Full coach view: the coach fills the stage and the trainee's own camera floats in a
      // corner of it, below the coach toolbar, without covering the view picker.
      await expect(size).toHaveValue('large');
      const layoutBox = (await page.locator('.trainee-video-layout').boundingBox())!;
      const selfStage = page.locator('.trainee-self-stage');
      for (const position of ['top-left', 'bottom-left', 'bottom-right', 'top-right']) {
        await page.getByRole('button', { name: 'More options', exact: true }).click();
        await page.getByLabel('Floating video position').selectOption(position);
        await page.getByRole('button', { name: 'Close panel' }).click();
        const card = (await selfStage.boundingBox())!;
        const picker = (await size.boundingBox())!;
        expect(card.x).toBeGreaterThanOrEqual(layoutBox.x);
        expect(card.y).toBeGreaterThanOrEqual(layoutBox.y);
        expect(card.x + card.width).toBeLessThanOrEqual(layoutBox.x + layoutBox.width + 1);
        expect(card.y + card.height).toBeLessThanOrEqual(layoutBox.y + layoutBox.height + 1);
        expect(card.width * card.height).toBeLessThan(layoutBox.width * layoutBox.height * 0.5);
        const coversPicker =
          Math.min(card.x + card.width, picker.x + picker.width) > Math.max(card.x, picker.x) &&
          Math.min(card.y + card.height, picker.y + picker.height) > Math.max(card.y, picker.y);
        expect(coversPicker, `${position} at ${viewport.width}`).toBe(false);
        // Counting is the coach's assistant: the trainee sees no set controls or count.
        await expect(page.getByRole('button', { name: 'Start set' })).toBeHidden();
        await expect(page.getByTestId('cumulative-reps')).toBeHidden();
        await expect(analyzer).toHaveAttribute('data-layout-fixture', fixtureId);
      }
      await expect(feed).toBeVisible();
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await changeSize('small');
    expect(await coachTile.evaluate((element) => getComputedStyle(element).boxShadow)).toBe('none');
    for (const selector of ['.coach-video-toolbar', '.meeting-tile-name', '.analyzer-topbar']) {
      expect(
        await page
          .locator(selector)
          .first()
          .evaluate((element) => getComputedStyle(element).backgroundImage),
      ).toBe('none');
    }
    // The chosen view survives a reload.
    await page.reload();
    await expect(size).toHaveValue('small');
    await expect(feed).toBeVisible();
    await expectInsideCamera();
    // No tracking cue, count, countdown or set footer for the trainee: a plain video call.
    for (const selector of [
      '.analyzer-footer',
      '.analysis-strip',
      '.start-countdown',
      '.camera-bottom',
    ])
      await expect(page.locator(selector)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Workout settings' })).toBeHidden();
    // The coach's assistant arms the set by itself and counts, with nothing shown to the
    // trainee: hold the start position, then one squat, without touching any control.
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.locator('.camera-analyzer[data-pose-tracked="true"]')).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Pause set', exact: true, includeHidden: true }),
    ).toBeAttached({ timeout: 15000 });
    await moveThroughAngles(page, [165, 150, 135, 120, 105, 95]);
    await page.waitForTimeout(350);
    await moveThroughAngles(page, [105, 120, 135, 150, 165, 180]);
    await expect(page.getByTestId('cumulative-reps')).toHaveText('01');
    await expect(page.getByTestId('cumulative-reps')).toBeHidden();
    await mkdir('docs/screenshots', { recursive: true });
    await page.screenshot({ path: 'docs/screenshots/compact-trainee-mobile.png' });
    await page.screenshot({ path: 'docs/screenshots/floating-coach-mobile.png' });
    const expandedAccessibility = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(expandedAccessibility.violations.map((violation) => violation.id)).toEqual([]);
  } finally {
    try {
      const users = await db.user.findMany({
        where: { email: { in: [coachEmail, traineeEmail] } },
        select: { id: true },
      });
      const ids = users.map((user) => user.id);
      await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
      await db.rateLimit.deleteMany({
        where: {
          OR: [
            ...ids.map((id) => ({ key: { contains: `:${id}:` } })),
            { key: { contains: coachAddress } },
            { key: { contains: traineeAddress } },
          ],
        },
      });
      await db.user.deleteMany({ where: { id: { in: ids } } });
    } finally {
      await db.$disconnect();
      await coach.close();
    }
  }
});
