import { isDisposableTestDatabase } from './disposable-database.mjs';
import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { provisionTestAdmin } from './local-studio-fixture.mjs';
import { grantLocalTestTerm } from './test-member-fixture.mjs';
import { mergeCookies } from './test-cookies.mjs';
process.loadEnvFile('.env');
const base = process.env.BETTER_AUTH_URL ?? 'http://localhost:3000';
if (!isDisposableTestDatabase() || !['localhost', '127.0.0.1'].includes(new URL(base).hostname))
  throw new Error('Local disposable database/server required.');
const db = new PrismaClient(),
  ids = [],
  prefix = randomUUID();
let checks = 0;
async function request(actor, path, body, expected = 200) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      Origin: base,
      'Content-Type': 'application/json',
      'X-Coaching-Client': '2',
      'x-forwarded-for': actor.ip,
      ...(actor.cookie ? { Cookie: actor.cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.headers.getSetCookie().length)
    actor.cookie = mergeCookies(actor.cookie, response.headers.getSetCookie());
  const data = await response.json();
  assert.equal(response.status, expected, `${path}: ${JSON.stringify(data)}`);
  checks++;
  return data;
}
async function account(name) {
  const actor = { ip: `2001:db8:${randomBytes(2).toString('hex')}::1`, cookie: '' };
  const email = `${name}-${prefix}@example.test`;
  await request(actor, '/api/auth/sign-up/email', {
    name: `Next ${name}`,
    email,
    password: randomBytes(24).toString('base64url'),
  });
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  ids.push(user.id);
  actor.id = user.id;
  await request(actor, '/api/command', {
    action: 'onboard',
    name: user.name,
    role: 'trainee',
    adult: true,
  });
  return actor;
}
try {
  const admin = await account('admin'),
    member = await account('member'),
    coach = await account('coach'),
    stranger = await account('stranger');
  const studio = await provisionTestAdmin(db, admin.id);
  await grantLocalTestTerm(db, studio.id, member.id);
  await db.studioRoleGrant.create({
    data: { studioId: studio.id, userId: coach.id, role: 'coach' },
  });
  const profile = await db.studioMember.findFirstOrThrow({
    where: { studioId: studio.id, userId: member.id },
  });
  await db.primaryCoachAssignment.create({ data: { memberId: profile.id, coachId: coach.id } });
  const day = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const path = `/api/nutrition?userId=${member.id}&date=${day}`;
  const targets = {
    calories: 2200,
    protein: 100,
    waterMl: 2000,
    preferences: 'Member-entered preferences',
    guidance: 'Agreed targets',
  };
  const entry = {
    id: randomUUID(),
    date: day,
    meal: 'Breakfast',
    description: 'Fixture oats',
    calories: 350,
    protein: 12.5,
    carbs: null,
    fat: null,
    waterMl: 250,
  };
  await request(stranger, path, undefined, 404);
  await request(admin, path, undefined, 404);
  await request(coach, path, undefined, 404);
  await request(member, '/api/nutrition', { action: 'entry', entry });
  await request(member, '/api/nutrition', { action: 'entry', entry });
  assert.equal(await db.nutritionEntry.count({ where: { userId: member.id } }), 1);
  checks++;
  await request(member, '/api/nutrition', {
    action: 'targets',
    userId: member.id,
    profile: targets,
  });
  const week = Array.from({ length: 7 }, () => ({
    Breakfast: '2 idli, 1 cup sambar',
    Lunch: '',
    Snack: '',
    Dinner: '',
  }));
  const weeklyCommand = { action: 'mealPlan', userId: member.id, week };
  await request(coach, '/api/nutrition', weeklyCommand, 404);
  await request(member, '/api/nutrition', { action: 'sharing', shareWithCoach: true });
  await request(coach, '/api/nutrition', weeklyCommand);
  await request(stranger, '/api/nutrition', weeklyCommand, 404);
  await request(member, '/api/nutrition', { ...weeklyCommand, week: week.slice(1) }, 400);
  assert.deepEqual((await request(member, path)).profile.weeklyMeals, week);

  const dayWeekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7;
  const timedWeek = week.map((row, index) =>
    index === dayWeekday ? { ...row, times: { Breakfast: '08:00' } } : row,
  );
  await request(coach, '/api/nutrition', {
    action: 'mealPlan',
    userId: member.id,
    week: timedWeek,
  });
  assert.equal(
    (await request(member, path)).profile.weeklyMeals[dayWeekday].times.Breakfast,
    '08:00',
  );
  await request(
    member,
    '/api/nutrition',
    { action: 'confirmMeal', date: day, slot: 'Breakfast', meal: 'stale meal' },
    409,
  );
  await request(
    coach,
    '/api/nutrition',
    {
      action: 'confirmMeal',
      userId: member.id,
      date: day,
      slot: 'Breakfast',
      meal: '2 idli, 1 cup sambar',
    },
    400,
  );
  await request(member, '/api/nutrition', {
    action: 'confirmMeal',
    date: day,
    slot: 'Breakfast',
    meal: '2 idli, 1 cup sambar',
  });
  await request(member, '/api/nutrition', {
    action: 'confirmMeal',
    date: day,
    slot: 'Breakfast',
    meal: '2 idli, 1 cup sambar',
  });
  assert.equal((await request(coach, path)).adherence.confirmed, 1);
  assert.equal((await request(member, path)).adherence.planned, week.length);
  await request(member, '/api/nutrition', {
    action: 'unconfirmMeal',
    date: day,
    slot: 'Breakfast',
  });
  assert.equal((await request(coach, path)).adherence.confirmed, 0);
  await request(coach, '/api/nutrition', weeklyCommand);
  checks += 8;

  assert.equal((await request(coach, path)).entries[0].protein, 12.5);
  checks++;
  await request(admin, path);
  await request(stranger, path, undefined, 404);
  await request(coach, '/api/nutrition', {
    action: 'targets',
    userId: member.id,
    profile: { ...targets, protein: 110 },
  });
  await request(
    stranger,
    '/api/nutrition',
    { action: 'targets', userId: member.id, profile: targets },
    404,
  );
  await request(
    stranger,
    '/api/nutrition',
    { action: 'entry', entry: { ...entry, description: 'Foreign overwrite' } },
    404,
  );
  await request(stranger, '/api/nutrition', { action: 'remove', id: entry.id });
  assert.equal((await request(member, path)).entries[0].description, entry.description);
  checks++;
  await request(
    member,
    '/api/nutrition',
    { action: 'entry', entry: { ...entry, protein: -1 } },
    400,
  );
  await request(member, `/api/nutrition?date=2026-02-30`, undefined, 400);
  await request(member, '/api/nutrition', { action: 'sharing', shareWithCoach: false });
  await request(coach, path, undefined, 404);
  await request(
    coach,
    '/api/nutrition',
    { action: 'targets', userId: member.id, profile: targets },
    404,
  );
  await request(member, '/api/nutrition', { action: 'sharing', shareWithCoach: true });
  await db.primaryCoachAssignment.delete({ where: { memberId: profile.id } });
  await request(coach, path, undefined, 404);
  const exported = await request(member, '/api/export');
  assert.equal(exported.nutritionEntries[0].description, entry.description);
  checks++;
  await request(member, '/api/nutrition', { action: 'remove', id: entry.id });
  assert.equal((await request(member, path)).entries.length, 0);
  checks++;
  await request(admin, '/api/studio-operations', {
    action: 'attendance',
    memberId: profile.id,
    date: day,
  });
  await request(
    stranger,
    '/api/studio-operations',
    {
      action: 'removeAttendance',
      memberId: profile.id,
      date: day,
      reason: 'Unauthorized correction',
    },
    403,
  );
  await request(admin, '/api/studio-operations', {
    action: 'removeAttendance',
    memberId: profile.id,
    date: day,
    reason: 'Fixture recorded in error',
  });
  assert.equal(await db.studioAttendance.count({ where: { memberId: profile.id } }), 0);
  assert.equal(
    (
      await db.auditEvent.findFirstOrThrow({
        where: { actorId: admin.id, action: 'attendance.correction' },
      })
    ).detailsJson.reason,
    'Fixture recorded in error',
  );
  checks += 2;
  const startsAt = new Date(Date.now() + 5 * 86400000).toISOString();
  const scheduled = {
    action: 'studioClass',
    title: 'Fixture studio class',
    trainer: 'Next admin',
    hostId: admin.id,
    location: 'Main studio',
    startsAt,
    duration: 45,
    capacity: 12,
    status: 'scheduled',
  };
  await request(admin, '/api/studio-operations', scheduled);
  await request(
    admin,
    '/api/command',
    {
      action: 'createClass',
      title: 'Conflict online class',
      hostId: admin.id,
      startsAt,
      duration: 30,
      capacity: 2,
      participantIds: [member.id],
    },
    409,
  );
  await request(admin, '/api/studio-operations', { ...scheduled, location: 'Other studio' }, 409);
  await request(
    admin,
    '/api/studio-operations',
    { ...scheduled, trainer: 'Next coach', hostId: coach.id },
    409,
  );
  await request(admin, '/api/studio-operations', {
    ...scheduled,
    trainer: 'Next coach',
    hostId: coach.id,
    location: 'Other studio',
  });
  await request(admin, '/api/studio-operations', {
    ...scheduled,
    startsAt: new Date(Date.parse(startsAt) + 45 * 60000).toISOString(),
  });
  // Coach counting assistant: the coach who ran a class lists and corrects its counted sets,
  // even when someone else is the trainee's primary coach; nobody else can list them.
  const host = await account('host');
  await db.studioRoleGrant.create({
    data: { studioId: studio.id, userId: host.id, role: 'coach' },
  });
  const hosted = await request(admin, '/api/command', {
    action: 'createClass',
    title: 'Assistant count class',
    hostId: host.id,
    startsAt: new Date(Date.now() + 5 * 86400000).toISOString(),
    duration: 30,
    capacity: 2,
    participantIds: [member.id],
  });
  const counted = await db.workoutSet.create({
    data: {
      clientId: randomUUID(),
      userId: member.id,
      classId: hosted.id,
      exercise: 'squat',
      ruleVersion: 'profile-v12',
      setNumber: 1,
      target: 12,
      reps: 9,
      activeMs: 40000,
      trackedMs: 38000,
      completed: false,
      startedAt: new Date(Date.now() - 60000),
      endedAt: new Date(Date.now() - 20000),
      measurement: { measurementSource: 'automatic', targetUnit: 'reps' },
    },
  });
  const listPath = `/api/workout-sets/corrections?classId=${hosted.id}&userId=${member.id}`;
  const listed = await request(host, listPath);
  assert.deepEqual(
    listed.sets.map((set) => [set.id, set.reps, set.source, set.correction]),
    [[counted.id, 9, 'automatic', null]],
  );
  checks++;
  for (const actor of [member, stranger, coach]) await request(actor, listPath, undefined, 404);
  const recount = {
    clientId: randomUUID(),
    setId: counted.id,
    reps: 12,
    holdMs: 0,
    reason: 'Coach recount during the live session',
  };
  await request(stranger, '/api/workout-sets/corrections', recount, 404);
  await request(host, '/api/workout-sets/corrections', recount);
  const fixed = await request(host, listPath);
  assert.deepEqual(fixed.sets[0].correction, { reps: 12, holdMs: 0 });
  // Append-only: the assistant's own count stays on the set.
  assert.equal((await db.workoutSet.findUniqueOrThrow({ where: { id: counted.id } })).reps, 9);
  checks += 2;
  await request(
    host,
    '/api/workout-sets/corrections',
    { ...recount, clientId: randomUUID(), reps: 400 },
    400,
  );
  await db.studioRoleGrant.updateMany({ where: { userId: coach.id }, data: { status: 'revoked' } });
  await request(coach, path, undefined, 404);
  console.log(
    `PASS: ${checks} nutrition privacy, durable journal, corrections, membership and trainer/class conflict checks.`,
  );
} finally {
  await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
