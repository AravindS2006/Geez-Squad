import { provisionTestAdmin } from './local-studio-fixture.mjs';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { mergeCookies } from './test-cookies.mjs';
process.loadEnvFile('.env');
const db = new PrismaClient(),
  origin = 'http://localhost:3000',
  key = randomUUID();
const today = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());
const next = new Date(`${today}T12:00:00Z`);
next.setUTCDate(next.getUTCDate() + 1);
const tomorrow = next.toISOString().slice(0, 10);
const addDays = (date, days) => {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const ids = [],
  agents = [];
let checks = 0;
function check(actual, expected, message) {
  assert.equal(actual, expected, message);
  checks++;
}
async function agent(name, role) {
  const session = {
    cookie: '',
    ip: `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}::1`,
  };
  session.call = async (path, body) => {
    const response = await fetch(origin + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'x-forwarded-for': session.ip,
        ...(session.cookie ? { Cookie: session.cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) session.cookie = mergeCookies(session.cookie, cookies);
    return { status: response.status, data: await response.json() };
  };
  const signup = await session.call('/api/auth/sign-up/email', {
    name,
    email: `studio-${role}-${agents.length}-${key}@example.test`,
    password: randomBytes(24).toString('base64url'),
  });
  check(signup.status, 200, 'signup');
  ids.push(signup.data.user.id);
  session.email = signup.data.user.email;
  check(
    (await session.call('/api/command', { action: 'onboard', role: 'trainee', name, adult: true }))
      .status,
    200,
    'onboarding',
  );
  if (role === 'coach') await provisionTestAdmin(db, signup.data.user.id);
  agents.push(session);
  return session;
}
try {
  check((await fetch(origin + '/api/studio-operations')).status, 401, 'anonymous cannot read');
  const a = await agent('Studio Test Owner', 'coach'),
    b = await agent('Other Studio Owner', 'coach'),
    member = await agent('Studio Test Member', 'trainee');
  check(
    (await member.call('/api/studio-operations')).status,
    403,
    'member cannot read owner operations',
  );
  const post = (c) => a.call('/api/studio-operations', c);
  const plan = await post({
    action: 'offer',
    name: 'Test monthly',
    description: 'Integration plan',
    durationDays: 30,
    pricePaise: 250000,
    active: true,
  });
  check(plan.status, 200, 'plan creation');
  const createMember = async (name, email) => {
    const r = await post({
      action: 'member',
      name,
      email,
      phone: '',
      goal: 'Strength',
      joinedOn: today,
      status: 'active',
    });
    check(r.status, 200, 'member creation');
    return r.data.id;
  };
  const first = await createMember('Studio Test Member', member.email),
    second = await createMember('Second Studio Member', `second-${key}@example.test`);
  check(
    (
      await post({
        action: 'member',
        name: 'Duplicate Member',
        email: member.email.toUpperCase(),
        phone: '',
        goal: '',
        joinedOn: today,
        status: 'active',
      })
    ).status,
    409,
    'duplicate email rejected',
  );
  const term = await post({
    action: 'term',
    memberId: first,
    offerId: plan.data.id,
    startsOn: today,
  });
  check(term.status, 200, 'membership assigned');
  check(
    (await post({ action: 'term', memberId: first, offerId: plan.data.id, startsOn: today }))
      .status,
    409,
    'overlap rejected',
  );
  check(
    (
      await b.call('/api/studio-operations', {
        action: 'term',
        memberId: first,
        offerId: plan.data.id,
        startsOn: today,
      })
    ).status,
    400,
    'cross-studio membership denied',
  );
  check(
    (
      await b.call('/api/studio-operations', {
        action: 'member',
        id: first,
        name: 'Malicious edit',
        email: '',
        phone: '',
        goal: '',
        joinedOn: today,
        status: 'active',
      })
    ).status,
    404,
    'cross-studio edit denied',
  );
  check(
    (await post({ action: 'attendance', memberId: second, date: today })).status,
    409,
    'unpaid unassigned member has no attendance access',
  );
  const payment = {
    action: 'payment',
    id: randomUUID(),
    termId: term.data.id,
    amountPaise: 100000,
    paidOn: today,
    method: 'UPI',
    reference: 'Integration payment',
  };
  check((await post(payment)).status, 200, 'partial payment');
  check((await post(payment)).status, 200, 'idempotent payment replay');
  check((await post({ ...payment, amountPaise: 100001 })).status, 409, 'changed replay rejected');
  check(
    (await post({ ...payment, id: randomUUID(), amountPaise: 200000 })).status,
    409,
    'overpayment rejected',
  );
  const race = await Promise.all(
    [1, 2].map(() => post({ ...payment, id: randomUUID(), amountPaise: 150000 })),
  );
  check(
    race.filter((r) => r.status === 200).length,
    1,
    'only one simultaneous final payment accepted',
  );
  check(race.filter((r) => r.status === 409).length, 1, 'concurrent overpayment blocked');
  check(
    (await post({ action: 'cancelTerm', id: term.data.id })).status,
    409,
    'paid term cannot be cancelled',
  );
  check(
    (await post({ action: 'attendance', memberId: first, date: today })).status,
    200,
    'member check-in',
  );
  check(
    (await post({ action: 'attendance', memberId: first, date: today })).status,
    200,
    'check-in replay',
  );
  check(
    (await post({ action: 'attendance', memberId: first, date: tomorrow })).status,
    400,
    'future attendance rejected',
  );
  check(
    (await post({ action: 'term', memberId: second, offerId: plan.data.id, startsOn: today }))
      .status,
    200,
    'second membership',
  );
  const classFields = {
    action: 'studioClass',
    title: 'Test floor class',
    trainer: 'Test Coach',
    location: 'Main studio',
    startsAt: new Date(`${tomorrow}T09:00:00+05:30`).toISOString(),
    duration: 45,
    capacity: 1,
    status: 'scheduled',
  };
  const studioClass = await post(classFields);
  check(studioClass.status, 200, 'studio class scheduled');
  check(
    (
      await post({
        action: 'booking',
        classId: studioClass.data.id,
        memberId: first,
        status: 'booked',
      })
    ).status,
    200,
    'first class booking',
  );
  check(
    (
      await post({
        action: 'booking',
        classId: studioClass.data.id,
        memberId: second,
        status: 'booked',
      })
    ).status,
    409,
    'class capacity enforced',
  );
  check(
    (
      await b.call('/api/studio-operations', {
        action: 'booking',
        classId: studioClass.data.id,
        memberId: first,
        status: 'cancelled',
      })
    ).status,
    409,
    'foreign class access denied',
  );
  check(
    (
      await post({
        action: 'booking',
        classId: studioClass.data.id,
        memberId: first,
        status: 'cancelled',
      })
    ).status,
    200,
    'booking cancellation',
  );
  check(
    (
      await post({
        action: 'booking',
        classId: studioClass.data.id,
        memberId: second,
        status: 'booked',
      })
    ).status,
    200,
    'released class place can be booked',
  );
  check(
    (await post({ ...classFields, id: studioClass.data.id, status: 'completed' })).status,
    400,
    'future class cannot be completed',
  );
  const pending = await db.studioJoinRequest.findUniqueOrThrow({ where: { memberId: first } });
  check(
    (await member.call('/api/studio-join-requests', { requestId: pending.id, action: 'accept' }))
      .status,
    403,
    'unverified identity cannot claim member data',
  );
  await db.user.update({ where: { id: ids[2] }, data: { emailVerified: true } });
  const requests = await member.call('/api/studio-join-requests');
  check(requests.data.requests.length, 1, 'member sees automatically created studio request');
  check(
    (await member.call('/api/studio-join-requests', { requestId: pending.id, action: 'accept' }))
      .status,
    200,
    'member accepts in app without coaching invitation',
  );
  check(
    (await member.call('/api/studio-join-requests', { requestId: pending.id, action: 'accept' }))
      .status,
    200,
    'acceptance retry is idempotent',
  );
  const self = await member.call('/api/my-membership');
  check(self.status, 200, 'member self view');
  check(self.data.memberships.length, 1, 'self view only own membership');
  check(self.data.memberships[0].id, first, 'self membership identity');
  const memberCheckIn = await member.call('/api/command', {
    action: 'checkIn',
    energy: 4,
    soreness: 1,
    effort: null,
    sleepHours: null,
    bodyweightKg: null,
    note: '',
  });
  check(memberCheckIn.status, 200, 'member check-in saved');
  // The daily check-in is a wellbeing report; it never records a studio visit.
  check(
    memberCheckIn.data.attendanceRecorded,
    undefined,
    'daily check-in leaves studio attendance',
  );
  check(
    (await post({ action: 'attendance', memberId: first, date: addDays(today, -91) })).status,
    400,
    'attendance outside the register window rejected',
  );
  const snapshot = await a.call('/api/studio-operations');
  check(snapshot.status, 200, 'persisted studio data');
  check(snapshot.data.members.length, 2, 'member register persisted');
  check(snapshot.data.payments.length, 2, 'payment replay creates no duplicate');
  check(
    snapshot.data.payments.reduce((s, p) => s + p.amountPaise, 0),
    250000,
    'exact collected balance',
  );
  check(snapshot.data.attendance.length, 1, 'attendance deduplicated');
  check(
    (await b.call('/api/studio-operations')).data.members.length,
    0,
    'other studio sees no private records',
  );
  check(
    (await b.call('/api/my-membership')).data.memberships.length,
    0,
    'unlinked account has no member details',
  );
  const enquiry = await post({
    action: 'enquiry',
    name: 'Enquiry Test',
    phone: '0000000000',
    interest: 'Strength',
    source: 'Walk-in',
    stage: 'trial',
    followUpOn: tomorrow,
    note: 'Local integration fixture',
  });
  check(enquiry.status, 200, 'enquiry saved');
  const profile = (await a.call('/api/studio-operations')).data.profiles[0];
  const coach = {
    action: 'staff',
    name: 'Test Coach',
    email: '',
    phone: '',
    role: 'Trainer',
    specialty: '',
    status: 'active',
  };
  check(
    (await post({ ...coach, showcaseKey: 'entry:missing' })).status,
    400,
    'missing coach rejected',
  );
  check(
    (
      await post({
        action: 'staff',
        showcaseKey: profile.key,
        name: 'Staff Test',
        email: '',
        phone: '',
        role: 'Trainer',
        specialty: 'Strength',
        birthDate: '1990-04-12',
        gender: 'Female',
        currentAddress: 'Fixture street',
        emergencyPhone: '8362941750',
        certification: 'Fitness test',
        identityProof: 'Test 1234',
        joinedOn: today,
        experienceYears: '6',
        status: 'active',
      })
    ).status,
    200,
    'staff directory saved',
  );
  const directory = (await a.call('/api/studio-operations')).data.staff;
  check(
    directory.find((s) => s.name === 'Staff Test').showcaseKey,
    profile.key,
    'showcase link saved',
  );
  check(
    (await post({ ...coach, showcaseKey: profile.key })).status,
    409,
    'duplicate coach rejected',
  );
  check(directory.find((s) => s.name === 'Staff Test').experienceYears, '6', 'experience retained');
  check(
    directory.find((s) => s.name === 'Staff Test').identityProof,
    'Test 1234',
    'ID reference retained',
  );
  check(
    (
      await post({
        action: 'details',
        name: 'Studio Test',
        phone: '',
        address: 'Test address',
        hours: '6 am – 9 pm',
      })
    ).status,
    200,
    'studio profile saved',
  );
  const deskUser = await agent('Reception test', 'reception');
  const deskCard = {
    ...coach,
    name: 'Reception test',
    email: deskUser.email,
    role: 'Receptionist',
  };
  const deskStaff = await post(deskCard);
  check(deskStaff.status, 200, 'desk staff profile');
  const permission = {
    action: 'deskAccess',
    id: deskStaff.data.id,
    expectedEmail: deskUser.email,
    level: 'visits',
  };
  check((await deskUser.call('/api/reception')).status, 403, 'job title does not grant access');
  await db.user.update({ where: { email: deskUser.email }, data: { emailVerified: true } });
  check((await post(permission)).status, 200, 'attendance grant');
  const deskRoster = await deskUser.call('/api/reception?q=Studio');
  check(deskRoster.status, 200, 'front desk lookup');
  check(
    deskRoster.data.members.some((m) => m.id === first),
    true,
    'member found',
  );
  check(
    /email|phone|feePaise|goal|payments|nutrition|identityProof/.test(
      JSON.stringify(deskRoster.data),
    ),
    false,
    'no private fields',
  );
  check(
    (await deskUser.call('/api/studio-operations')).status,
    403,
    'reception cannot read finances',
  );
  check(
    (await deskUser.call('/api/studio-floor')).status,
    403,
    'reception cannot read assessments',
  );
  const month = today.slice(0, 7),
    resources = '/api/studio-resources?month=' + month;
  const shift = {
    action: 'shift',
    staffId: deskStaff.data.id,
    date: today,
    start: '06:00',
    finish: '15:00',
    status: 'Present',
  };
  check((await deskUser.call(resources)).status, 403, 'reception cannot view staff or payroll');
  check((await b.call(resources, shift)).status, 404, 'shift cannot target another studio');
  check((await a.call(resources, shift)).status, 200, 'shift attendance');
  check(
    (await a.call(resources, { ...shift, date: tomorrow })).status,
    400,
    'no future attendance',
  );
  const pay = {
    action: 'pay',
    staffId: deskStaff.data.id,
    month,
    salaryPaise: 2100000,
    commissionPaise: 18000,
    paid: true,
  };
  check((await a.call(resources, pay)).status, 200, 'owner records paid salary');
  check((await a.call(resources, { ...pay, salaryPaise: 0 })).status, 409, 'paid record locked');
  const asset = {
    action: 'asset',
    tag: 'G-101',
    label: 'Treadmill',
    due: today,
    status: 'Available',
  };
  check((await a.call(resources, asset)).status, 200, 'add equipment');
  check((await a.call(resources, asset)).status, 409, 'duplicate tag blocked');
  const book = (await a.call(resources)).data;
  check(
    book.staff.find((row) => row.id === shift.staffId).pay[0].commissionPaise,
    18000,
    'monthly commission saved',
  );
  const service = {
    action: 'service',
    id: randomUUID(),
    assetId: book.assets[0].id,
    date: today,
    due: tomorrow,
    status: 'Under repair',
    note: 'Replace worn belt',
    costPaise: 50000,
  };
  check((await b.call(resources, service)).status, 404, 'asset scoped to studio');
  check((await a.call(resources, service)).status, 200, 'log repair');
  check((await a.call(resources)).data.assets[0].services[0].note, service.note, 'service history');
  const deskBooking = {
    action: 'booking',
    classId: studioClass.data.id,
    memberId: first,
    status: 'waitlisted',
  };
  check((await deskUser.call('/api/reception', deskBooking)).status, 403, 'attendance only grant');
  for (let n = 0; n < 2; n++)
    check(
      (await deskUser.call('/api/reception', { action: 'visit', memberId: first })).status,
      200,
      'check-in retry',
    );
  check(
    await db.studioAttendance.count({ where: { memberId: first, date: today } }),
    1,
    'one visit per day',
  );
  check((await post({ ...permission, level: 'bookings' })).status, 200, 'booking grant');
  check((await deskUser.call('/api/reception', deskBooking)).status, 200, 'desk waitlist');
  check(
    (await deskUser.call('/api/reception', { ...deskBooking, status: 'cancelled' })).status,
    200,
    'desk cancel',
  );
  check(
    (await post({ ...deskCard, id: deskStaff.data.id, status: 'inactive' })).status,
    200,
    'deactivate staff',
  );
  check((await deskUser.call('/api/reception')).status, 403, 'inactive staff access removed');
  const badOrigin = await fetch(origin + '/api/studio-operations', {
    method: 'POST',
    headers: {
      Origin: 'https://invalid.example',
      'Content-Type': 'application/json',
      Cookie: a.cookie,
    },
    body: JSON.stringify(payment),
  });
  check(badOrigin.status, 403, 'cross-origin mutation rejected');
  check(
    (await member.call('/api/export')).data.studioRecords.length,
    1,
    'personal export includes linked studio records',
  );
  check(
    (
      await post({
        action: 'member',
        id: first,
        name: 'Studio Test Member',
        email: `contact-${key}@example.test`,
        phone: '',
        goal: 'Strength',
        joinedOn: today,
        status: 'active',
      })
    ).status,
    200,
    'linked contact email can change',
  );
  check(
    (await member.call('/api/my-membership')).data.memberships[0].id,
    first,
    'contact email edit preserves account ownership',
  );
  const waiting = await post({
    action: 'booking',
    classId: studioClass.data.id,
    memberId: first,
    status: 'waitlisted',
  });
  check(waiting.status, 200, 'staff can join the queue for a member');
  const third = await createMember('Third in line', '');
  check(
    (await post({ action: 'term', memberId: third, offerId: plan.data.id, startsOn: today }))
      .status,
    200,
    'membership for next waiting member',
  );
  const nextWaiting = await post({ ...deskBooking, memberId: third });
  check(nextWaiting.status, 200, 'second reservation on waiting list');
  const suspended = await post({
    action: 'member',
    id: second,
    name: 'Second Studio Member',
    email: `second-${key}@example.test`,
    phone: '',
    goal: 'Strength',
    joinedOn: today,
    status: 'paused',
  });
  check(suspended.status, 200, 'pause member');
  check(suspended.data.releasedBookings, 1, 'pause releases future booking capacity');
  check(
    (await db.studioBooking.findUniqueOrThrow({ where: { id: waiting.data.id } })).status,
    'booked',
    'pause promotes next member',
  );
  const nextReservation = () =>
    db.studioBooking.findUniqueOrThrow({ where: { id: nextWaiting.data.id } });
  check(
    (await nextReservation()).status,
    'waitlisted',
    'one released place advances only the first member',
  );
  const original = await db.memberTerm.findFirstOrThrow({
    where: { memberId: first, status: 'active', startsOn: { lte: today }, endsOn: { gte: today } },
  });
  const transferTo = await createMember('Transfer recipient', '');
  const adjust = {
    action: 'adjustTerm',
    id: original.id,
    expectedEnd: original.endsOn,
    effectiveOn: tomorrow,
    change: { kind: 'transfer', memberId: transferTo },
  };
  check(
    (await b.call('/api/studio-operations', adjust)).status,
    404,
    'different studio cannot transfer a term',
  );
  check((await post(adjust)).status, 200, 'transfer unused membership days');
  check((await post(adjust)).status, 409, 'stale adjustment cannot duplicate unused days');
  check(
    (await db.memberTerm.findFirstOrThrow({ where: { memberId: transferTo } })).startsOn,
    tomorrow,
    'coverage begins on transfer date',
  );
  check(
    (await db.studioBooking.findUniqueOrThrow({ where: { id: waiting.data.id } })).status,
    'cancelled',
    'transfer releases ineligible reservations',
  );
  check((await nextReservation()).status, 'booked', 'transfer advances the second waiting member');
  const futureEmail = `studio-trainee-${agents.length}-${key}@example.test`;
  const futureMember = await createMember('Future account', futureEmail);
  const futureClient = await agent('Future account', 'trainee');
  await db.user.update({ where: { email: futureEmail }, data: { emailVerified: true } });
  let futureRequests = (await futureClient.call('/api/studio-join-requests')).data.requests;
  check(futureRequests.length, 1, 'account created later discovers existing request');
  check(
    (
      await futureClient.call('/api/studio-join-requests', {
        requestId: futureRequests[0].id,
        action: 'decline',
      })
    ).status,
    200,
    'client may decline',
  );
  check(
    (await futureClient.call('/api/my-membership')).data.memberships.length,
    0,
    'declining exposes no membership history',
  );
  check(
    (await post({ action: 'memberAccess', memberId: futureMember, operation: 'sendEmail' })).status,
    502,
    'local email mode reports delivery failure while retaining the request',
  );
  futureRequests = (await futureClient.call('/api/studio-join-requests')).data.requests;
  check(futureRequests.length, 1, 'resend restores one pending request');
  check(
    (await post({ action: 'memberAccess', memberId: futureMember, operation: 'withdraw' })).status,
    200,
    'owner can withdraw',
  );
  check(
    (
      await futureClient.call('/api/studio-join-requests', {
        requestId: futureRequests[0].id,
        action: 'accept',
      })
    ).status,
    409,
    'withdrawn request cannot be accepted',
  );
  console.log(
    `PASS: ${checks} studio operations API checks, including membership lifecycle, concurrent payments, physical class capacity, owner isolation, and member self view.`,
  );
} finally {
  for (const id of ids) {
    await db.auditEvent.deleteMany({ where: { actorId: id } });
    await db.rateLimit.deleteMany({ where: { key: { contains: `:${id}:` } } });
    await db.user.deleteMany({ where: { id } });
  }
  for (const a of agents) await db.rateLimit.deleteMany({ where: { key: { contains: a.ip } } });
  await db.$disconnect();
}
