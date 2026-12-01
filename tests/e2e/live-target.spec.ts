import { provisionTestAdmin } from './support/admin';
import { grantStudioTerm } from './support/membership';
import { chromium, expect, test, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import { randomBytes, randomUUID } from 'node:crypto';

process.loadEnvFile('.env');

/** A pose worker whose two arm angles the test sets (0 = curled, 170 = extended). */
async function addArmFixture(page: Page) {
  await page.addInitScript(() => {
    const fixture = window as unknown as { armAngles: number[] };
    fixture.armAngles = [170, 170];
    class PoseWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      postMessage(data: {
        type: string;
        width: number;
        height: number;
        timestamp: number;
        bitmap?: ImageBitmap;
      }) {
        if (data.type === 'init') {
          setTimeout(
            () => this.onmessage?.({ data: { type: 'ready', variant: 'heavy', delegate: 'CPU' } }),
            10,
          );
          return;
        }
        const pose = Array.from({ length: 33 }, () => ({
          x: 0.5,
          y: 0.5,
          visibility: 0.95,
          presence: 0.95,
        }));
        for (const side of [0, 1]) {
          const x = side ? 0.7 : 0.3,
            rad = (fixture.armAngles[side] * Math.PI) / 180;
          pose[11 + side] = { x, y: 0.2, visibility: 0.95, presence: 0.95 };
          pose[13 + side] = { x, y: 0.42, visibility: 0.95, presence: 0.95 };
          pose[15 + side] = {
            x: x + (Math.sin(rad) * 0.22 * data.height) / data.width,
            y: 0.42 - Math.cos(rad) * 0.22,
            visibility: 0.95,
            presence: 0.95,
          };
          pose[23 + side] = { x, y: 0.65, visibility: 0.95, presence: 0.95 };
        }
        data.bitmap?.close();
        setTimeout(
          () =>
            this.onmessage?.({
              data: {
                type: 'result',
                poses: [pose],
                timestamp: data.timestamp,
                width: data.width,
                height: data.height,
                inferenceMs: 8,
              },
            }),
          5,
        );
      }
      terminate() {}
    }
    window.Worker = PoseWorker as unknown as typeof Worker;
  });
}

/** One curl of the left arm only; the right arm stays extended. */
async function leftCurl(page: Page) {
  for (const angle of [170, 150, 120, 85, 45, 0, 30, 70, 100, 130, 160, 170]) {
    await page.evaluate((value) => {
      (window as unknown as { armAngles: number[] }).armAngles = [value, 170];
    }, angle);
    await page.waitForTimeout(100);
  }
}

test('a coach-chosen side makes one-arm curls count in the live room', async () => {
  test.setTimeout(90000);
  const browser = await chromium.launch({
    channel: 'msedge',
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
  });
  const address = () =>
    `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`;
  const coachAddress = address();
  const traineeAddress = address();
  const coach = await browser.newContext({ extraHTTPHeaders: { 'x-forwarded-for': coachAddress } });
  const trainee = await browser.newContext({
    viewport: { width: 390, height: 844 },
    extraHTTPHeaders: { 'x-forwarded-for': traineeAddress },
  });
  const page = await trainee.newPage();
  const db = new PrismaClient();
  const fixtureId = randomUUID();
  const coachEmail = `target-coach-${fixtureId}@example.test`;
  const traineeEmail = `target-trainee-${fixtureId}@example.test`;
  const origin = 'http://localhost:3000';
  const headers = { Origin: origin };
  try {
    for (const [request, name, email] of [
      [coach.request, 'Target Coach', coachEmail],
      [trainee.request, 'Target Trainee', traineeEmail],
    ] as const) {
      const signup = await request.post(`${origin}/api/auth/sign-up/email`, {
        headers,
        data: { name, email, password: 'Local-Integration-Only-12345' },
      });
      expect(signup.ok()).toBe(true);
      if (email === coachEmail) await provisionTestAdmin(db, email);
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
    const accepted = await trainee.request.post(`${origin}/api/command`, {
      headers,
      data: { action: 'acceptInvite', code: (await invite.json()).code },
    });
    expect(accepted.ok()).toBe(true);
    const traineeUser = await db.user.findUniqueOrThrow({ where: { email: traineeEmail } });
    await grantStudioTerm(db, traineeEmail);
    const created = await coach.request.post(`${origin}/api/command`, {
      headers,
      data: {
        action: 'createClass',
        title: 'One-arm curls',
        startsAt: new Date(Date.now() + 3600000).toISOString(),
        duration: 30,
        capacity: 2,
        participantIds: [traineeUser.id],
      },
    });
    expect(created.ok()).toBe(true);
    const session = await created.json();
    const control = (data: Record<string, unknown>) =>
      coach.request.post(`${origin}/api/command`, {
        headers,
        data: { action: 'classControl', id: session.id, ...data },
      });
    expect((await control({ control: 'start' })).ok()).toBe(true);
    expect((await control({ control: 'exercise', exercise: 'curl' })).ok()).toBe(true);
    // Out-of-range targets are refused.
    expect((await control({ control: 'target', sets: 0 })).status()).toBe(400);
    // Only the class coach may set the target.
    expect(
      (
        await trainee.request.post(`${origin}/api/command`, {
          headers,
          data: { action: 'classControl', id: session.id, control: 'target', armMode: 'left' },
        })
      ).ok(),
    ).toBe(false);

    await addArmFixture(page);
    await page.goto(`/studio/${session.id}`);
    await page.getByRole('button', { name: 'Enable camera', exact: true }).click();
    await expect(page.locator('.camera-analyzer[data-pose-tracked="true"]')).toBeVisible();
    const reps = page.getByTestId('cumulative-reps');
    const phase = page.locator('.phase-text');
    // Without a coach choice the assistant counts alternating curls: one arm alone gives no
    // completed pair, so nothing counts (the reported problem).
    await expect(phase).toHaveText('arm extended', { timeout: 20000 });
    await leftCurl(page);
    await expect(reps).toHaveText('00');

    // The coach picks the left arm and a 1 × 2 target: one-arm curls now count and the set
    // finishes at the coach's target.
    expect((await control({ control: 'target', armMode: 'left', sets: 1, reps: 2 })).ok()).toBe(
      true,
    );
    const state = await (
      await coach.request.get(`${origin}/api/classes/${session.id}`, {
        headers: { 'X-Coaching-Client': '2' },
      })
    ).json();
    expect(state.liveTarget).toEqual({ armMode: 'left', sets: 1, reps: 2 });
    await expect(page.locator('.camera-bottom span').first()).toHaveText('Set 1 / 1');
    await expect(phase).toHaveText('arm extended', { timeout: 20000 });
    await leftCurl(page);
    await expect(reps).toHaveText('01');
    await leftCurl(page);
    await expect(reps).toHaveText('02');
    await expect(phase).toHaveText('Complete');
    // More sets after the last one reopen the workout to rest; fewer again finish it, and a
    // finished workout counts nothing more.
    expect((await control({ control: 'target', sets: 2 })).ok()).toBe(true);
    await expect(phase).toHaveText('Resting');
    await expect(page.locator('.camera-bottom span').first()).toHaveText('Set 2 / 2');
    expect((await control({ control: 'target', sets: 1 })).ok()).toBe(true);
    await expect(phase).toHaveText('Complete');
    await leftCurl(page);
    await expect(reps).toHaveText('02');

    // Choosing another movement clears the side, sets and reps.
    expect((await control({ control: 'exercise', exercise: 'squat' })).ok()).toBe(true);
    const next = await (
      await coach.request.get(`${origin}/api/classes/${session.id}`, {
        headers: { 'X-Coaching-Client': '2' },
      })
    ).json();
    expect(next.liveTarget).toBeNull();
    // A side the movement does not have is refused.
    expect((await control({ control: 'target', armMode: 'left' })).status()).toBe(400);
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
      await browser.close();
    }
  }
});
