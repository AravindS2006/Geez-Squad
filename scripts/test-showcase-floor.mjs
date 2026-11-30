/**
 * Isolated-runner checks for the landing showcase (admin-managed coaches, achievers and
 * challenges with photos), the studio floor (mobility screens and coach-logged sessions) and
 * the front-desk self check-in: who may read and write what, across roles and studios, and
 * idempotent retries. Run against the local disposable server:
 * node scripts/local-coaching-check.mjs floor
 */
import { isDisposableTestDatabase } from './disposable-database.mjs';
import { PrismaClient } from '@prisma/client';
import assert from 'node:assert/strict';
import { createHmac, randomBytes, randomUUID } from 'node:crypto';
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

async function send(actor, path, { body, raw, type, method } = {}, expected = 200) {
  const response = await fetch(base + path, {
    method: method ?? (body || raw ? 'POST' : 'GET'),
    headers: {
      Origin: base,
      'X-Coaching-Client': '2',
      'x-forwarded-for': actor.ip,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(raw ? { 'Content-Type': type } : {}),
      ...(actor.cookie ? { Cookie: actor.cookie } : {}),
    },
    body: body ? JSON.stringify(body) : raw,
  });
  if (response.headers.getSetCookie().length)
    actor.cookie = mergeCookies(actor.cookie, response.headers.getSetCookie());
  assert.equal(response.status, expected, `${path}: ${response.status}`);
  checks++;
  return response;
}
const json = async (...args) => (await send(...args)).json();
const post = (actor, path, body, expected) => json(actor, path, { body }, expected);

async function account(name) {
  const actor = { ip: `2001:db8:${randomBytes(2).toString('hex')}::2`, cookie: '' };
  const email = `${name}-${prefix}@example.test`;
  await post(actor, '/api/auth/sign-up/email', {
    name: `Floor ${name}`,
    email,
    password: randomBytes(24).toString('base64url'),
  });
  const user = await db.user.findUniqueOrThrow({ where: { email } });
  ids.push(user.id);
  actor.id = user.id;
  await post(actor, '/api/command', {
    action: 'onboard',
    name: user.name,
    role: 'trainee',
    adult: true,
  });
  return actor;
}

/** A tiny but valid WebP (RIFF/WEBP header) so the magic-number check passes. */
const webp = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([26, 0, 0, 0]),
  Buffer.from('WEBPVP8L'),
  Buffer.from([
    13, 0, 0, 0, 0x2f, 0, 0, 0, 0x10, 0x07, 0x10, 0x11, 0x11, 0x88, 0x88, 0xfe, 0x07, 0x00,
  ]),
]);
const studioDay = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

try {
  const admin = await account('admin'),
    coach = await account('coach'),
    otherCoach = await account('othercoach'),
    member = await account('member'),
    classmate = await account('classmate'),
    rival = await account('rival'),
    stranger = await account('stranger');
  const anonymous = { ip: `2001:db8:${randomBytes(2).toString('hex')}::3`, cookie: '' };
  const studio = await provisionTestAdmin(db, admin.id, 'Floor studio');
  const rivalStudio = await provisionTestAdmin(db, rival.id, 'Rival floor studio');
  for (const person of [member, classmate]) await grantLocalTestTerm(db, studio.id, person.id);
  for (const staff of [coach, otherCoach])
    await db.studioRoleGrant.create({
      data: { studioId: studio.id, userId: staff.id, role: 'coach' },
    });
  const profile = await db.studioMember.findFirstOrThrow({
    where: { studioId: studio.id, userId: member.id },
  });
  await db.primaryCoachAssignment.create({ data: { memberId: profile.id, coachId: coach.id } });

  // ---------- Showcase ----------
  await send(coach, '/api/showcase', {}, 403);
  await send(stranger, '/api/showcase', {}, 403);
  await send(anonymous, '/api/showcase', {}, 401);
  const image = await json(admin, '/api/showcase/images', { raw: webp, type: 'image/webp' });
  assert.match(image.url, /^\/api\/showcase\/images\//);
  checks++;
  await send(
    admin,
    '/api/showcase/images',
    { raw: Buffer.from('not an image at all'), type: 'image/webp' },
    415,
  );
  await send(admin, '/api/showcase/images', { raw: webp, type: 'image/gif' }, 415);
  await send(coach, '/api/showcase/images', { raw: webp, type: 'image/webp' }, 403);
  const rivalImage = await json(rival, '/api/showcase/images', { raw: webp, type: 'image/webp' });
  const entry = {
    kind: 'coach',
    name: 'Test Coach',
    role: 'Head coach',
    body: 'Bio',
    metric: '9 years',
    extra: 'ACE',
    tags: ['Strength'],
    instagram: '@geezsquad2.0',
    month: '',
    imageId: image.id,
    published: false,
  };
  await post(
    admin,
    '/api/showcase',
    { action: 'save', entry: { ...entry, imageId: rivalImage.id } },
    404,
  );
  await post(
    admin,
    '/api/showcase',
    { action: 'save', entry: { ...entry, instagram: 'no spaces' } },
    400,
  );
  const saved = await post(admin, '/api/showcase', { action: 'save', entry });
  const second = await post(admin, '/api/showcase', {
    action: 'save',
    entry: { ...entry, name: 'Second Coach', imageId: null, published: true },
  });
  // Draft photos stay private until the entry is published.
  await send(anonymous, image.url, {}, 404);
  await send(rival, image.url, {}, 404);
  await send(admin, image.url, {}, 200);
  await post(rival, '/api/showcase', { action: 'publish', id: saved.id, published: true }, 404);
  await post(rival, '/api/showcase', { action: 'remove', id: saved.id }, 404);
  await post(admin, '/api/showcase', { action: 'publish', id: saved.id, published: true });
  const publicPhoto = await send(anonymous, image.url, {}, 200);
  assert.equal(publicPhoto.headers.get('content-type'), 'image/webp');
  assert.match(publicPhoto.headers.get('cache-control'), /^public/);
  checks += 2;
  await post(admin, '/api/showcase', { action: 'move', id: second.id, direction: 'up' });
  const listed = await json(admin, '/api/showcase');
  assert.deepEqual(
    listed.entries.filter((row) => row.kind === 'coach').map((row) => row.name),
    ['Second Coach', 'Test Coach'],
  );
  assert.equal(listed.entries.find((row) => row.id === saved.id).instagram, 'geezsquad2.0');
  checks += 2;
  const rivalList = await json(rival, '/api/showcase');
  assert.equal(rivalList.entries.length, 0);
  checks++;
  await post(
    admin,
    '/api/showcase',
    { action: 'save', entry: { ...entry, id: saved.id, kind: 'achiever' } },
    400,
  );
  await post(admin, '/api/showcase', { action: 'remove', id: saved.id });
  // The photo goes with its last entry.
  assert.equal(await db.showcaseImage.count({ where: { id: image.id } }), 0);
  checks++;

  // ---------- Studio floor ----------
  const roster = await json(coach, '/api/studio-floor');
  assert.match(roster.checkInCode, /^\d{4}$/);
  assert.deepEqual(
    roster.members.map((row) => row.id),
    [profile.id],
  );
  checks += 2;
  const otherRoster = await json(otherCoach, '/api/studio-floor');
  assert.equal(otherRoster.members.length, 0);
  checks++;
  await send(member, '/api/studio-floor', {}, 403);
  await send(otherCoach, `/api/studio-floor?memberId=${profile.id}`, {}, 404);
  await send(rival, `/api/studio-floor?memberId=${profile.id}`, {}, 404);
  const today = studioDay();
  const scores = {
    deepSquat: 2,
    toeTouch: 2,
    shoulderReach: 2,
    hipSwitch: 2,
    ankleWall: 2,
    thoracic: 2,
  };
  const assessed = await post(coach, '/api/studio-floor', {
    action: 'assess',
    memberId: profile.id,
    assessedOn: today,
    scores,
    note: 'Ankles first',
  });
  assert.equal(assessed.total, 67);
  checks++;
  await post(
    coach,
    '/api/studio-floor',
    {
      action: 'assess',
      memberId: profile.id,
      assessedOn: today,
      scores: { ...scores, toeTouch: 4 },
    },
    400,
  );
  await post(
    otherCoach,
    '/api/studio-floor',
    { action: 'assess', memberId: profile.id, assessedOn: today, scores },
    404,
  );
  const sessionId = `floor-${randomBytes(6).toString('hex')}`;
  const session = {
    action: 'session',
    id: sessionId,
    memberId: profile.id,
    date: today,
    startedAt: new Date(Date.now() - 50 * 60_000).toISOString(),
    endedAt: new Date().toISOString(),
    focus: 'Strength',
    exercises: [
      {
        exercise: 'squat',
        name: 'Squat',
        sets: [
          { reps: 10, loadKg: 40 },
          { reps: 8, loadKg: 45 },
        ],
      },
    ],
    energy: 4,
    note: 'Great depth',
  };
  await post(coach, '/api/studio-floor', session);
  // A retried save updates the same session instead of adding another.
  await post(coach, '/api/studio-floor', { ...session, note: 'Great depth, retried' });
  assert.equal(await db.studioSession.count({ where: { memberId: profile.id } }), 1);
  assert.equal(
    await db.studioAttendance.count({ where: { memberId: profile.id, date: today } }),
    1,
  );
  checks += 2;
  await post(otherCoach, '/api/studio-floor', session, 404);
  await post(
    admin,
    '/api/studio-floor',
    {
      ...session,
      memberId: (
        await db.studioMember.findFirstOrThrow({
          where: { studioId: studio.id, userId: classmate.id },
        })
      ).id,
    },
    404,
  );
  await post(
    coach,
    '/api/studio-floor',
    { ...session, id: `floor-${randomBytes(6).toString('hex')}`, date: '2099-01-01' },
    400,
  );
  const detail = await json(coach, `/api/studio-floor?memberId=${profile.id}`);
  assert.equal(detail.sessions[0].note, 'Great depth, retried');
  assert.equal(detail.assessments[0].scores.deepSquat, 2);
  checks += 2;

  // ---------- Front-desk self check-in ----------
  const code =
    createHmac('sha256', process.env.BETTER_AUTH_SECRET)
      .update(`check-in:${studio.id}:${today}`)
      .digest()
      .readUInt32BE(0) % 10_000;
  const todayCode = String(code).padStart(4, '0');
  assert.equal(roster.checkInCode, todayCode);
  checks++;
  const wrong = todayCode === '0000' ? '0001' : '0000';
  await post(classmate, '/api/my-studio', { code: wrong }, 400);
  await post(classmate, '/api/my-studio', { code: 'abcd' }, 400);
  await post(stranger, '/api/my-studio', { code: todayCode }, 403);
  await post(rival, '/api/my-studio', { code: todayCode }, 403);
  const first = await post(classmate, '/api/my-studio', { code: todayCode });
  const again = await post(classmate, '/api/my-studio', { code: todayCode });
  assert.equal(first.alreadyCheckedIn, false);
  assert.equal(again.alreadyCheckedIn, true);
  checks += 2;
  const mine = await json(member, '/api/my-studio');
  assert.equal(mine.isMember, true);
  assert.equal(mine.checkedInToday, true);
  assert.deepEqual([...mine.days[0].kinds].sort(), ['assessment', 'session', 'visit']);
  assert.equal(mine.sessions[0].totals.volume, 760);
  assert.equal(mine.assessments[0].total, 67);
  assert.ok(mine.streak >= 1);
  checks += 6;
  const theirs = await json(classmate, '/api/my-studio');
  assert.equal(theirs.sessions.length, 0);
  assert.equal(theirs.assessments.length, 0);
  assert.deepEqual(theirs.days[0].kinds, ['visit']);
  checks += 3;
  const outsider = await json(stranger, '/api/my-studio');
  assert.equal(outsider.isMember, false);
  checks++;
  await db.showcaseImage.deleteMany({ where: { studioId: { in: [studio.id, rivalStudio.id] } } });
  console.log(`PASS: ${checks} showcase, studio floor and front-desk check-in checks.`);
} finally {
  await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
