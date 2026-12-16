/**
 * Isolated-runner checks for session reports, weekly reports, the community feed,
 * challenges and direct messages: who may read and write what, across roles and studios.
 * Run against the local disposable server: node scripts/local-coaching-check.mjs reports
 */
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
    name: `Squad ${name}`,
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
    coach = await account('coach'),
    otherCoach = await account('othercoach'),
    member = await account('member'),
    classmate = await account('classmate'),
    rivalAdmin = await account('rival'),
    stranger = await account('stranger');
  const studio = await provisionTestAdmin(db, admin.id, 'Reports studio');
  await provisionTestAdmin(db, rivalAdmin.id, 'Rival studio');
  for (const person of [member, classmate]) await grantLocalTestTerm(db, studio.id, person.id);
  for (const staff of [coach, otherCoach])
    await db.studioRoleGrant.create({
      data: { studioId: studio.id, userId: staff.id, role: 'coach' },
    });
  const profile = await db.studioMember.findFirstOrThrow({
    where: { studioId: studio.id, userId: member.id },
  });
  await db.primaryCoachAssignment.create({
    data: { memberId: profile.id, coachId: coach.id, assignedAt: new Date(Date.now() - 86400000) },
  });

  // A finished 1-on-1 hosted by the coach, with saved sets for the member.
  const startedAt = new Date(Date.now() - 2 * 3600000);
  const session = await db.classSession.create({
    data: {
      studioId: studio.id,
      hostId: coach.id,
      title: '1-on-1 · Squad member',
      startsAt: startedAt,
      startedAt,
      endedAt: new Date(startedAt.getTime() + 40 * 60000),
      status: 'completed',
      capacity: 1,
    },
  });
  await db.enrollment.create({ data: { classId: session.id, userId: member.id } });
  for (const [n, reps] of [
    [1, 10],
    [2, 7],
  ])
    await db.workoutSet.create({
      data: {
        clientId: randomUUID(),
        userId: member.id,
        classId: session.id,
        exercise: 'squat',
        ruleVersion: 'profile-v12',
        setNumber: n,
        target: 10,
        reps,
        activeMs: 40000,
        trackedMs: 40000,
        formScore: 70,
        qualityScore: 68,
        rangeDegrees: 28,
        repSeconds: 2,
        completed: reps >= 10,
        startedAt: new Date(startedAt.getTime() + n * 120000),
        endedAt: new Date(startedAt.getTime() + n * 120000 + 40000),
      },
    });
  await db.checkIn.create({
    data: {
      userId: member.id,
      energy: 4,
      soreness: 2,
      bodyweightKg: 70,
      note: '',
      // The report uses the latest check-in before the session ended.
      createdAt: new Date(startedAt.getTime() - 3600000),
    },
  });
  const reportPath = `/api/session-reports?classId=${session.id}&userId=${member.id}`;

  // Session report: trainee and host coach yes; others 404.
  const own = await request(member, reportPath);
  assert.equal(own.report.totals.reps, 17);
  assert.equal(own.canShare, false);
  const hosted = await request(coach, reportPath);
  assert.equal(hosted.canShare, true);
  assert.equal(hosted.report.calories.basis, 'check-in');
  assert.ok(hosted.report.weaknesses.some((w) => w.issue === 'range'));
  assert.ok(hosted.report.corrective.blocks.length >= 3);
  checks += 4;
  await request(admin, reportPath);
  await request(otherCoach, reportPath, undefined, 404);
  await request(classmate, reportPath, undefined, 404);
  await request(rivalAdmin, reportPath, undefined, 404);
  await request(stranger, reportPath, undefined, 404);
  // Email delivery is disabled in the isolated runner; the route says so instead of sending.
  await request(
    coach,
    '/api/session-reports',
    { action: 'email', classId: session.id, userId: member.id },
    503,
  );

  // Weekly report: self, primary coach and admin; unassigned coach and others no.
  const weekly = await request(member, '/api/weekly-report');
  assert.equal(weekly.report.thisWeek.sets, 2);
  checks++;
  await request(coach, `/api/weekly-report?userId=${member.id}`);
  await request(admin, `/api/weekly-report?userId=${member.id}`);
  await request(otherCoach, `/api/weekly-report?userId=${member.id}`, undefined, 404);
  await request(classmate, `/api/weekly-report?userId=${member.id}`, undefined, 404);
  await request(rivalAdmin, `/api/weekly-report?userId=${member.id}`, undefined, 404);
  // Only staff email progress reports: the trainee cannot email their own (studio's request).
  await request(member, '/api/weekly-report', { action: 'email' }, 403);
  await request(member, '/api/weekly-report', { action: 'email', userId: member.id }, 403);

  // Community: studio-scoped feed, author or staff moderation, staff-only challenges.
  await request(stranger, '/api/community', undefined, 403);
  const posted = await request(member, '/api/community', {
    action: 'post',
    kind: 'win',
    text: 'Ten duck-walk lengths!',
  });
  await request(member, '/api/community', { action: 'post', kind: 'announcement', text: 'x' }, 403);
  const staffPost = await request(coach, '/api/community', {
    action: 'post',
    kind: 'announcement',
    text: 'Mobility advent starts today',
  });
  await request(classmate, '/api/community', { action: 'react', postId: posted.id, emoji: 'fire' });
  await request(classmate, '/api/community', {
    action: 'comment',
    postId: posted.id,
    text: 'Legend!',
  });
  const feed = await request(member, '/api/community');
  const mine = feed.posts.find((p) => p.id === posted.id);
  assert.equal(mine.reactions.fire, 1);
  assert.equal(mine.commentCount, 1);
  checks += 2;
  const rivalFeed = await request(rivalAdmin, '/api/community');
  assert.ok(!rivalFeed.posts.some((p) => p.id === posted.id));
  checks++;
  await request(
    rivalAdmin,
    '/api/community',
    { action: 'react', postId: posted.id, emoji: 'fire' },
    404,
  );
  await request(member, '/api/community', { action: 'deletePost', id: staffPost.id }, 403);
  await request(member, '/api/community', { action: 'pin', id: posted.id, pinned: true }, 403);
  await request(coach, '/api/community', { action: 'pin', id: posted.id, pinned: true });
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const challenge = {
    action: 'createChallenge',
    title: 'Duck walk ladder',
    description: 'Add a length every week',
    unit: 'lengths',
    goal: 30,
    startsOn: today,
    endsOn: today,
  };
  await request(member, '/api/community', challenge, 403);
  const created = await request(coach, '/api/community', challenge);
  await request(member, '/api/community', {
    action: 'logChallenge',
    challengeId: created.id,
    amount: 4,
  });
  await request(
    rivalAdmin,
    '/api/community',
    { action: 'logChallenge', challengeId: created.id, amount: 4 },
    404,
  );
  const board = (await request(classmate, '/api/community')).challenges.find(
    (c) => c.id === created.id,
  );
  assert.equal(board.leaders[0].userId, member.id);
  assert.equal(board.leaders[0].total, 4);
  checks += 2;
  await request(coach, '/api/community', { action: 'deletePost', id: posted.id });

  // Direct messages: trainee ↔ own coach; never another trainee or another studio.
  const contacts = await request(member, '/api/messages');
  const contactIds = contacts.contacts.map((c) => c.id);
  assert.ok(contactIds.includes(coach.id) && !contactIds.includes(admin.id));
  assert.ok(!contactIds.includes(otherCoach.id) && !contactIds.includes(classmate.id));
  checks += 2;
  await request(member, '/api/messages', { recipientId: coach.id, text: 'See you at 6!' });
  await request(member, '/api/messages', { recipientId: classmate.id, text: 'hi' }, 404);
  await request(member, '/api/messages', { recipientId: otherCoach.id, text: 'hi' }, 404);
  await request(member, '/api/messages', { recipientId: rivalAdmin.id, text: 'hi' }, 404);
  await request(stranger, '/api/messages', { recipientId: coach.id, text: 'hi' }, 403);
  await request(member, '/api/messages', { recipientId: admin.id, text: 'hi' }, 404);
  await request(admin, '/api/messages', { recipientId: member.id, text: 'hi' }, 404);
  const coachList = await request(coach, '/api/messages');
  assert.equal(coachList.contacts.find((c) => c.id === member.id).unread, 1);
  checks++;
  const thread = await request(coach, `/api/messages?with=${member.id}`);
  assert.equal(thread.messages.at(-1).text, 'See you at 6!');
  checks++;
  const read = await db.directMessage.findFirstOrThrow({ where: { senderId: member.id } });
  assert.ok(read.readAt);
  checks++;
  await request(otherCoach, `/api/messages?with=${member.id}`, undefined, 404);
  async function voice(actor, peer, expected = 200, size = 16000) {
    const response = await fetch(base + '/api/messages/voice?to=' + peer.id, {
      method: 'POST',
      headers: { Origin: base, Cookie: actor.cookie, 'Content-Type': 'application/octet-stream' },
      body: new Uint8Array(size),
    });
    assert.equal(response.status, expected);
    checks++;
    return response.json();
  }
  async function playback(actor, note, expected = 200) {
    const response = await fetch(base + '/api/messages/voice?id=' + note.id, {
      headers: { Cookie: actor.cookie },
    });
    assert.equal(response.status, expected);
    checks++;
    if (expected === 200) {
      assert.match(response.headers.get('cache-control'), /no-store/);
      assert.equal(response.headers.get('content-type'), 'audio/wav');
      assert.equal((await response.arrayBuffer()).byteLength, 16044);
    }
  }
  const note = await voice(coach, member);
  await playback(member, note);
  await playback(coach, await voice(member, coach));
  await playback(admin, note, 404);
  await playback(classmate, note, 404);
  await voice(member, classmate, 404);
  await voice(member, coach, 413, 960002);
  await voice(member, coach, 400, 15999);
  const received = await request(member, '/api/messages?with=' + coach.id);
  assert.equal(received.messages.find((m) => m.id === note.id).voice, true);
  assert.ok(!JSON.stringify(received).includes('samples'));
  {
    const feedback = '/api/feedback';
    const review = {
      action: 'submit',
      sessionId: 'live:' + session.id,
      answers: {
        coachRating: 4,
        communicationRating: 5,
        workoutRating: 3,
        explanationRating: 4,
        personalAttentionRating: 5,
        progressRating: 4,
        motivationRating: 4,
        overallRating: 3,
        recommendCoach: true,
        positive: ['Tracks my progress'],
        improve: [],
        anonymous: true,
        comments: 'Private comment',
      },
    };
    await request(member, feedback, review, 403);
    await db.enrollment.updateMany({
      where: { classId: session.id },
      data: { consentAt: startedAt },
    });
    await request(classmate, feedback, review, 403);
    await request(member, feedback, review);
    await request(member, feedback, review, 409);
    const mine = (await request(member, feedback)).mine[0];
    assert.equal(mine.sessionId, review.sessionId);
    await request(member, feedback, {
      ...review,
      editId: mine.id,
      answers: { ...review.answers, coachRating: 5 },
    });
    assert.equal((await request(admin, feedback)).reviews[0].clientId, member.id);
    assert.equal((await request(coach, feedback)).reviews.length, 0);
    for (const client of [classmate, await account('third')]) {
      if (client !== classmate) await grantLocalTestTerm(db, studio.id, client.id);
      const memberRow = await db.studioMember.findFirstOrThrow({
        where: { studioId: studio.id, userId: client.id },
      });
      await db.primaryCoachAssignment.create({
        data: { memberId: memberRow.id, coachId: coach.id },
      });
      const workout = await db.studioSession.create({
        data: {
          studioId: studio.id,
          memberId: memberRow.id,
          coachId: coach.id,
          startedAt,
          endedAt: new Date(),
          date: '2026-12-10',
          exercises: [],
        },
      });
      await request(client, feedback, { ...review, sessionId: 'floor:' + workout.id });
      const own = (await request(client, feedback)).mine[0];
      await db.clientFeedback.update({
        where: { id: own.id },
        data: { createdAt: new Date(Date.now() - 90000000) },
      });
      await request(client, feedback, { ...review, sessionId: own.sessionId, editId: own.id }, 409);
    }
    const inbox = await request(coach, feedback);
    assert.equal(inbox.reviews.length, 3);
    for (const privateDetail of [member.id, session.id, 'Private comment', 'Squad member'])
      assert.ok(!JSON.stringify(inbox).includes(privateDetail));
    assert.ok(inbox.reviews.every((r) => !r.date && !r.clientId && !r.sessionId));
    assert.equal(inbox.reviews.find((r) => r.id === mine.id).coachRating, 5);
    assert.equal((await request(rivalAdmin, feedback)).reviews.length, 0);
    const reply = { action: 'reply', id: mine.id, response: 'Thank you' };
    await request(otherCoach, feedback, reply, 404);
    await request(coach, feedback, reply);
    await request(coach, feedback, reply, 404);
    await request(member, feedback, { ...review, editId: mine.id }, 409);
    assert.equal((await request(member, feedback)).mine[0].reply, reply.response);
  }
  // Reassignment ends the old coach's access to the thread.
  await db.primaryCoachAssignment.update({
    where: { memberId: profile.id },
    data: { coachId: otherCoach.id },
  });
  await request(coach, `/api/messages?with=${member.id}`, undefined, 404);
  await request(otherCoach, `/api/messages?with=${member.id}`);
  await playback(coach, note, 404);
  await playback(otherCoach, note, 404);
  await voice(coach, member, 404);
  console.log(
    `PASS: ${checks} session report, weekly report, community, challenge and direct message checks.`,
  );
} finally {
  await db.auditEvent.deleteMany({ where: { actorId: { in: ids } } });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.$disconnect();
}
