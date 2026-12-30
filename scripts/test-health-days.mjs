import assert from 'node:assert/strict';
import { PrismaClient } from '@prisma/client';
import { createSignedInFixture } from './a11y-signed-in-fixture.mjs';
const base = process.env.BETTER_AUTH_URL;
if (
  !/^http:\/\/localhost:\d+$/.test(base) ||
  !process.env.DATABASE_URL?.endsWith('/test-results/coaching-phase.db') ||
  !process.env.DATABASE_URL.startsWith('file:')
)
  throw Error('Use isolated runner');
const db = new PrismaClient();
let fixture;
try {
  fixture = await createSignedInFixture(db, base);
  const { trainee, owner, coach } = fixture;
  async function call(
    actor,
    body,
    status = 200,
    path = '/api/health-days?userId=' + encodeURIComponent(trainee.id),
  ) {
    const response = await fetch(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { Origin: base, Cookie: actor.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, status, path);
    return response.json();
  }
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const userId = trainee.id;
  await call(trainee, undefined, 403, '/api/coach-review');
  await call(coach, undefined, 200, '/api/coach-review?userId=' + encodeURIComponent(userId));
  const month = date.slice(0, 7);
  const quest = await fetch(base + '/api/quest-progress', {
    method: 'PUT',
    headers: { Origin: base, Cookie: trainee.cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      month,
      mode: 'merge',
      progress: { level: 'beginner', checkedDays: [date, date], drillsDay: '', drillsDone: [] },
    }),
  });
  assert.equal(quest.status, 200);
  const progressPath = '/api/quest-progress?month=' + month;
  assert.deepEqual((await call(trainee, undefined, 200, progressPath)).progress.checkedDays, [
    date,
  ]);
  assert.equal((await call(coach, undefined, 200, progressPath)).progress, null);
  await call(coach, undefined, 404, progressPath + '&userId=' + encodeURIComponent(userId));
  const feed = (action) =>
    call(trainee, { action, timeZone: 'Asia/Kolkata' }, 200, '/api/calendar/ics');
  const first = new URL((await feed('create')).feedUrl, base);
  const readFeed = (url) => fetch(base + url.pathname);
  const initial = await readFeed(first);
  assert.equal(initial.status, 200);
  assert.match(await initial.text(), /BEGIN:VCALENDAR/);
  const rotated = new URL((await feed('rotate')).feedUrl, base);
  assert.equal((await readFeed(first)).status, 404);
  assert.equal((await readFeed(rotated)).status, 200);
  await feed('revoke');
  assert.equal((await readFeed(rotated)).status, 404);
  console.log('Calendar rotation, quest isolation and coach review checks passed');
  const id = crypto.randomUUID();
  await call(
    coach,
    { action: 'create', id, userId, title: 'Review movement', dueOn: date },
    200,
    '/api/coach-tasks',
  );
  for (const action of ['complete', 'reopen'])
    await call(coach, { action, id }, 200, '/api/coach-tasks');
  await call(trainee, undefined, 403, '/api/coach-tasks');
  const plan = await call(
    coach,
    {
      action: 'savePlan',
      name: 'First week',
      description: 'Baseline',
      blocks: [{ exercise: 'squat', reps: 8, sets: 2, rest: 30 }],
    },
    200,
    '/api/command',
  );
  await call(coach, { action: 'assignPlan', userId, planId: plan.id }, 200, '/api/command');
  await db.workoutPlan.update({ where: { id: plan.id }, data: { name: 'Second week' } });
  const history = await call(trainee, undefined, 200, '/api/plan-history');
  assert.equal(history.versions[0].name, 'First week');
  const week = Array(7).fill({ Breakfast: 'Idli', Lunch: '', Snack: '', Dinner: '' });
  await call(trainee, { action: 'mealPlan', userId, week }, 200, '/api/nutrition');
  const meal = { action: 'confirmMeal', date, slot: 'Breakfast', meal: 'Idli' };
  await call(trainee, { ...meal, meal: 'Old plan' }, 409, '/api/nutrition');
  await call(trainee, meal, 200, '/api/nutrition');
  await call(coach, undefined, 404, '/api/nutrition?userId=' + userId);
  await call(trainee, { action: 'sharing', shareWithCoach: true }, 200, '/api/nutrition');
  const journal = await call(coach, undefined, 200, '/api/nutrition?userId=' + userId);
  assert.equal(journal.confirmations[0].meal, 'Idli');
  await call(trainee, undefined, 200, '/api/calendar');
  await call(
    coach,
    {
      action: 'createClass',
      title: 'Collision test',
      startsAt: new Date(Date.now() + 600000).toISOString(),
      duration: 45,
      capacity: 5,
      participantIds: [userId],
    },
    409,
    '/api/command',
  );
  const upload = {
    action: 'import',
    file: { version: 1, source: 'Health Connect', days: [{ date: '2026-01-01', steps: 351 }] },
  };
  await call(trainee, upload);
  assert.equal((await call(coach)).days.length, 0);
  await call(owner, undefined, 404);
  const share = { action: 'share', coachId: coach.id, ids: [(await call(trainee)).days[0].id] };
  await call(trainee, share);
  assert.equal((await call(coach)).days[0].steps, 351);
  await call(trainee, upload);
  assert.equal((await call(coach)).days.length, 0);
  await call(trainee, share, 409);
  const current = await call(trainee);
  assert.equal(current.days.length, 1);
  share.ids = [current.days[0].id];
  await call(trainee, share);
  await call(trainee, { action: 'revoke' });
  assert.equal((await call(coach)).days.length, 0);
  await call(trainee, share);
  await db.primaryCoachAssignment.updateMany({
    where: { coachId: coach.id },
    data: { coachId: owner.id, assignedAt: new Date() },
  });
  await call(coach, undefined, 404);
  assert.equal((await call(owner)).days.length, 0);
  await call(trainee, { action: 'delete' });
  assert.equal((await call(trainee)).days.length, 0);
  console.log('Phone activity privacy and replacement checks passed');
} finally {
  await fixture?.cleanup();
  await db.$disconnect();
}
