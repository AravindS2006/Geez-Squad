import { provisionTestAdmin } from './support/admin';
import { grantStudioTerm } from './support/membership';
import { expect, test } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';
import AxeBuilder from '@axe-core/playwright';

process.loadEnvFile('.env');

// The coach reads a trainee's session totals and fixes a count from the live-room inspector
// without scrolling past the video. Only disposable local users and sets are created.
test('coach sees session totals and fixes a count in the live inspector', async ({ page }) => {
  test.setTimeout(60000);
  const fixtureId = randomUUID();
  const email = `counts-coach-${fixtureId}@example.test`;
  const traineeId = randomUUID();
  const db = new PrismaClient();
  await page.context().setExtraHTTPHeaders({
    'x-forwarded-for': `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`,
  });
  const headers = { Origin: 'http://localhost:3000' };
  try {
    const signup = await page.request.post('/api/auth/sign-up/email', {
      headers,
      data: { name: 'Counts Coach', email, password: 'Local-Integration-Only-12345' },
    });
    expect(signup.ok()).toBe(true);
    await provisionTestAdmin(db, email);
    const setup = await page.request.post('/api/command', {
      headers,
      data: { action: 'onboard', name: 'Counts Coach', role: 'trainee', adult: true },
    });
    expect(setup.ok()).toBe(true);
    const coach = await db.user.findUniqueOrThrow({ where: { email } });
    const studio = await db.studio.findUniqueOrThrow({ where: { ownerId: coach.id } });
    await db.user.create({
      data: {
        id: traineeId,
        name: 'Count Trainee',
        email: `counts-trainee-${fixtureId}@example.test`,
        role: 'trainee',
        memberships: { create: { studioId: studio.id } },
      },
    });
    await grantStudioTerm(db, traineeId);
    const scheduled = await page.request.post('/api/command', {
      headers,
      data: {
        action: 'createClass',
        title: 'Count fixing rehearsal',
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        duration: 30,
        capacity: 1,
        includeAllClients: true,
        participantIds: [],
      },
    });
    expect(scheduled.ok()).toBe(true);
    const session = await scheduled.json();
    const started = await page.request.post('/api/command', {
      headers,
      data: { action: 'classControl', id: session.id, control: 'start' },
    });
    expect(started.ok()).toBe(true);
    await db.enrollment.update({
      where: { classId_userId: { classId: session.id, userId: traineeId } },
      data: {
        metric: {
          create: {
            exercise: 'squat',
            revision: 0,
            reps: 4,
            score: 83,
            confidence: 0.95,
            phase: 'working',
            cue: 'Return to standing under control.',
          },
        },
      },
    });
    const now = Date.now();
    const saved = (setNumber: number, reps: number, exercise = 'squat', holdMs = 0) => ({
      clientId: randomUUID(),
      userId: traineeId,
      classId: session.id,
      exercise,
      ruleVersion: 'test',
      setNumber,
      target: 10,
      reps,
      holdMs,
      activeMs: 40000,
      trackedMs: 40000,
      completed: true,
      startedAt: new Date(now - (5 - setNumber) * 60000 - 40000),
      endedAt: new Date(now - (5 - setNumber) * 60000),
    });
    const [first] = await db.$transaction([
      db.workoutSet.create({ data: saved(1, 10) }),
      db.workoutSet.create({ data: saved(2, 8) }),
      db.workoutSet.create({ data: saved(3, 9) }),
      db.workoutSet.create({ data: saved(1, 0, 'plank', 30000) }),
    ]);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/studio/${session.id}`);
    await page.getByRole('button', { name: /^Focus Count Trainee(?:,|$)/ }).click();
    const inspector = page.getByRole('complementary', { name: 'Selected trainee details' });
    const counts = inspector.getByRole('region', { name: 'Counts for Count Trainee' });
    const totals = counts.locator('dl');
    await expect(totals).toContainText('Sets4');
    await expect(totals).toContainText('Reps27');
    await expect(totals).toContainText('Hold30 s');

    const axe = await new AxeBuilder({ page }).include('.monitor-inspector').analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);

    for (const viewport of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 844, height: 390 },
    ]) {
      await page.setViewportSize(viewport);
      await expect(counts).toBeVisible();
      // The totals sit in view inside the panel instead of below a full-height video.
      const panel = (await inspector.boundingBox())!;
      const totalsBox = (await totals.boundingBox())!;
      expect(totalsBox.y + totalsBox.height, JSON.stringify(viewport)).toBeLessThanOrEqual(
        panel.y + panel.height + 1,
      );
      await page.screenshot({
        path: `test-results/coach-counts-${viewport.width}x${viewport.height}.png`,
      });
    }

    await page.setViewportSize({ width: 1440, height: 900 });
    const field = counts.getByRole('spinbutton', { name: 'Bodyweight squat set 1 count in reps' });
    await field.fill('12');
    await page.screenshot({ path: 'test-results/coach-counts-editing.png' });
    await counts.getByRole('button', { name: 'Save 12 reps' }).click();
    await expect(counts.getByRole('status')).toHaveText('Set 1 now counts 12 reps.');
    await expect(totals).toContainText('Reps29');
    await expect(counts).toContainText('1 set fixed by you');
    const corrections = await db.workoutCorrection.findMany({ where: { setId: first.id } });
    expect(corrections).toHaveLength(1);
    expect(corrections[0]).toMatchObject({ reps: 12, holdMs: 0, actorId: coach.id });
    // The original measurement stays as it was (append-only correction).
    expect((await db.workoutSet.findUniqueOrThrow({ where: { id: first.id } })).reps).toBe(10);

    // Enter in the field saves too; the stepper still works.
    await counts.getByRole('button', { name: 'One less for Bodyweight squat set 2' }).click();
    await counts
      .getByRole('spinbutton', { name: 'Bodyweight squat set 2 count in reps' })
      .press('Enter');
    await expect(counts.getByRole('status')).toHaveText('Set 2 now counts 7 reps.');
    await expect(totals).toContainText('Reps28');
  } finally {
    await db.user.deleteMany({ where: { id: traineeId } }).catch(() => undefined);
    await db.$disconnect();
  }
});
