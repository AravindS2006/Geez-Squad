import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { TestApiError } from './route-mocks';

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  localRateLimit: vi.fn(),
  rateLimit: vi.fn(),
  studioAccess: vi.fn(),
  traineeStudioIds: vi.fn(),
  studioMemberFindMany: vi.fn(),
  classSessionFindMany: vi.fn(),
  classSessionFindFirst: vi.fn(),
  studioClassFindMany: vi.fn(),
  studioClassFindFirst: vi.fn(),
  userFindMany: vi.fn(),
  userFindUnique: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security', () => ({
  ApiError: TestApiError,
  safeError: (error: unknown) => {
    if (error instanceof TestApiError)
      return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof ZodError)
      return Response.json(
        { error: error.issues[0]?.message ?? 'Please check the fields.' },
        { status: 400 },
      );
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  },
  requireUser: mocks.requireUser,
  localRateLimit: mocks.localRateLimit,
  rateLimit: mocks.rateLimit,
}));
vi.mock('@/lib/request-log', () => ({
  loggedRoute: (_route: string, handler: (request: Request) => Promise<Response>) => handler,
}));
vi.mock('@/lib/site', () => ({
  siteOrigin: () => 'https://geez.example.test',
}));
vi.mock('@/lib/studio-access', async () => {
  const actual = await vi.importActual<typeof import('../src/lib/studio-access')>(
    '../src/lib/studio-access',
  );
  return {
    ...actual,
    studioAccess: mocks.studioAccess,
    traineeStudioIds: mocks.traineeStudioIds,
  };
});
vi.mock('@/lib/db', () => ({
  db: {
    studioMember: { findMany: mocks.studioMemberFindMany },
    classSession: {
      findMany: mocks.classSessionFindMany,
      findFirst: mocks.classSessionFindFirst,
    },
    studioClass: {
      findMany: mocks.studioClassFindMany,
      findFirst: mocks.studioClassFindFirst,
    },
    user: {
      findMany: mocks.userFindMany,
      findUnique: mocks.userFindUnique,
    },
  },
}));

import {
  buildCalendarIcs,
  calendarEventKey,
  calendarEventUid,
  calendarExportFilename,
  detectEventCollisions,
  escapeIcsText,
  eventDaysInZone,
  eventOverlapsWeek,
  eventRangeInZone,
  foldIcsLine,
  formatWeekRangeLabel,
  groupEventsByDay,
  isValidDateKey,
  isValidTimeZone,
  onlineEventsFromWorkspace,
  parseEventKey,
  shiftWeek,
  sortWaitlistQueue,
  weekDays,
  weekStartDay,
  type CalendarEvent,
} from '@/lib/calendar';
import { readAuthorizedCalendarEvent, readCalendarAgenda } from '@/lib/calendar-server';
import { GET as calendarGet } from '@/app/api/calendar/route';
import { GET as exportGet } from '@/app/api/calendar/export/route';
import { demoData } from '@/lib/demo';

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  const id = overrides.id ?? 'ev1';
  const kind = overrides.kind ?? 'online';
  const startsAt = overrides.startsAt ?? '2026-12-30T13:00:00.000Z';
  const duration = overrides.duration ?? 45;
  return {
    key: calendarEventKey(kind, id),
    id,
    kind,
    uid: calendarEventUid(kind, id),
    title: 'Strength foundations',
    startsAt,
    duration,
    endsAt: new Date(Date.parse(startsAt) + duration * 60_000).toISOString(),
    status: 'scheduled',
    hostId: 'coach-1',
    hostName: 'Alex Morgan',
    location: kind === 'online' ? 'Online live room' : 'Main studio',
    capacity: 10,
    bookedCount: 2,
    waitlistCount: 0,
    viewerStatus: 'hosting',
    waitlistPosition: null,
    canOpenRoom: kind === 'online',
    canManage: true,
    eligibleToBook: false,
    sequence: 0,
    ...overrides,
  };
}

describe('calendar date, week, and timezone helpers', () => {
  it('validates dates and timezones strictly', () => {
    expect(isValidDateKey('2026-12-30')).toBe(true);
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);
    expect(isValidTimeZone('Asia/Kolkata')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus_Mons')).toBe(false);
  });

  it('computes Monday-Sunday weeks cleanly across year boundaries', () => {
    expect(weekStartDay('2026-12-30')).toBe('2026-12-28');
    expect(weekStartDay('2027-01-03')).toBe('2026-12-28');
    const days = weekDays('2026-12-30');
    expect(days).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(shiftWeek('2026-12-30', 1)).toBe('2027-01-04');
    expect(formatWeekRangeLabel(days)).toContain('2026');
    expect(formatWeekRangeLabel(days)).toContain('2027');
  });

  it('handles midnight-ending and midnight-crossing sessions per timezone', () => {
    // 2026-12-30 18:30Z = 2026-12-31 00:00 IST (exact midnight boundary on end)
    const endsAtMidnight = makeEvent({ startsAt: '2026-12-30T17:30:00.000Z', duration: 60 });
    expect(eventDaysInZone(endsAtMidnight, 'Asia/Kolkata')).toEqual(['2026-12-30']);

    // 2026-12-30 18:00Z = 2026-12-30 23:30 IST -> 2026-12-31 00:30 IST
    const crossesMidnight = makeEvent({ startsAt: '2026-12-30T18:00:00.000Z', duration: 60 });
    expect(eventDaysInZone(crossesMidnight, 'Asia/Kolkata')).toEqual(['2026-12-30', '2026-12-31']);
    expect(eventRangeInZone(crossesMidnight, 'Asia/Kolkata').crossesMidnight).toBe(true);

    // Sunday 23:30 IST crosses into Monday of the next week.
    const sundayNight = makeEvent({ startsAt: '2027-01-03T18:00:00.000Z', duration: 60 });
    expect(eventOverlapsWeek(sundayNight, weekDays('2027-01-04'), 'Asia/Kolkata')).toBe(true);
    expect(
      groupEventsByDay([crossesMidnight], ['2026-12-30', '2026-12-31'], 'Asia/Kolkata')[1].events,
    ).toHaveLength(1);
  });

  it('shows studio IST time alongside local time when outside India', () => {
    const ev = makeEvent({ startsAt: '2026-12-30T13:00:00.000Z', duration: 45 });
    expect(eventRangeInZone(ev, 'Asia/Kolkata').studioRange).toBeNull();
    const london = eventRangeInZone(ev, 'Europe/London');
    expect(london.studioRange).toMatch(/IST$/);
    const ny = eventRangeInZone(
      makeEvent({ startsAt: '2026-12-30T20:00:00.000Z', duration: 45 }),
      'America/New_York',
    );
    expect(ny.studioRange).toMatch(/^Thu .*IST$/);
  });

  it('parses event keys safely and preserves waitlist FIFO queue ordering', () => {
    expect(parseEventKey('online:abc_123')).toEqual({ kind: 'online', id: 'abc_123' });
    expect(parseEventKey('physical:sc-1')).toEqual({ kind: 'physical', id: 'sc-1' });
    expect(parseEventKey('other:sc-1')).toBeNull();
    expect(parseEventKey('online:bad/id')).toBeNull();

    const sorted = sortWaitlistQueue([
      { id: 'b', queueOrder: 2 },
      { id: 'c', queueOrder: null },
      { id: 'a', queueOrder: 1 },
      { id: 'd', queueOrder: 2 },
    ]);
    expect(sorted.map((item) => item.id)).toEqual(['a', 'b', 'd', 'c']);
  });
});

describe('collision detection', () => {
  it('flags same-host physical/online overlaps, room overlaps, and personal overlaps', () => {
    const online = makeEvent({ id: 'o1', kind: 'online', hostId: 'c1', viewerStatus: 'hosting' });
    const physical = makeEvent({
      id: 'p1',
      kind: 'physical',
      hostId: 'c1',
      location: 'Main studio',
      startsAt: '2026-12-30T13:15:00.000Z',
      viewerStatus: 'hosting',
    });
    const sameRoom = makeEvent({
      id: 'p2',
      kind: 'physical',
      hostId: 'c2',
      location: ' main studio ',
      startsAt: '2026-12-30T13:30:00.000Z',
      viewerStatus: null,
    });
    const otherCoachRoom = makeEvent({
      id: 'p3',
      kind: 'physical',
      hostId: 'c3',
      location: 'Movement floor',
      startsAt: '2026-12-30T13:00:00.000Z',
      viewerStatus: null,
    });
    const backToBack = makeEvent({
      id: 'o2',
      kind: 'online',
      hostId: 'c1',
      startsAt: '2026-12-30T13:45:00.000Z',
      viewerStatus: 'hosting',
    });
    const disjoint = makeEvent({
      id: 'o3',
      kind: 'online',
      hostId: 'c1',
      startsAt: '2026-12-30T14:30:00.000Z',
      viewerStatus: 'hosting',
    });
    const cancelled = makeEvent({
      id: 'p4',
      kind: 'physical',
      hostId: 'c1',
      status: 'cancelled',
      viewerStatus: 'hosting',
    });

    const conflicts = detectEventCollisions([
      online,
      physical,
      sameRoom,
      otherCoachRoom,
      backToBack,
      disjoint,
      cancelled,
    ]);
    expect(conflicts.get('online:o1')?.map((c) => c.kind)).toEqual(['host']);
    expect(
      conflicts
        .get('physical:p1')
        ?.map((c) => c.kind)
        .sort(),
    ).toEqual(['host', 'host', 'room']);
    expect(conflicts.get('physical:p2')?.map((c) => c.kind)).toEqual(['room']);
    expect(conflicts.has('physical:p3')).toBe(false);
    // o2 starts when o1 ends (no o1 conflict), but overlaps p1 (13:15–14:00).
    expect(conflicts.get('online:o2')?.map((c) => c.withKey)).toEqual(['physical:p1']);
    expect(conflicts.has('online:o3')).toBe(false);
    expect(conflicts.has('physical:p4')).toBe(false);
  });

  it('flags viewer personal overlap across different hosts without flagging waitlist items', () => {
    const a = makeEvent({ id: 'a', hostId: 'c1', viewerStatus: 'enrolled' });
    const b = makeEvent({
      id: 'b',
      kind: 'physical',
      hostId: 'c2',
      location: 'Main studio',
      viewerStatus: 'booked',
    });
    const c = makeEvent({
      id: 'c',
      kind: 'physical',
      hostId: 'c3',
      location: 'Movement floor',
      viewerStatus: 'waitlisted',
    });
    const conflicts = detectEventCollisions([a, b, c]);
    expect(conflicts.get('online:a')?.[0].kind).toBe('personal');
    expect(conflicts.get('physical:b')?.[0].kind).toBe('personal');
    expect(conflicts.has('physical:c')).toBe(false);
  });
});

describe('RFC 5545 .ics export', () => {
  it('escapes special characters and prevents CRLF injection', () => {
    expect(escapeIcsText('Strength, Mobility; Core\\Flow\r\nLine 2')).toBe(
      'Strength\\, Mobility\\; Core\\\\Flow\\nLine 2',
    );
    expect(escapeIcsText('Bad\r\nATTENDEE:evil@example.test', true)).toBe(
      'Bad ATTENDEE:evil@example.test',
    );
  });

  it('folds long UTF-8 lines at 75 octets without splitting multibyte characters', () => {
    const line = `SUMMARY:${'🏋️ Strength & Mobility '.repeat(6)}`;
    const folded = foldIcsLine(line);
    const segments = folded.split('\r\n');
    expect(segments.length).toBeGreaterThan(1);
    const encoder = new TextEncoder();
    for (const seg of segments) {
      expect(encoder.encode(seg).length).toBeLessThanOrEqual(75);
      expect(seg.includes('\uFFFD')).toBe(false);
    }
    expect(folded.replace(/\r\n /g, '')).toBe(line);
  });

  it('keeps stable UIDs across reschedules and cancellations and omits roster/private fields', () => {
    const original = makeEvent({
      id: 'session-42',
      kind: 'online',
      title: 'Mobility; Core',
      startsAt: '2026-12-30T13:00:00.000Z',
      sequence: 1,
      roster: [{ id: 'u1', name: 'Secret Trainee Name', status: 'booked' }],
    });
    const rescheduled = makeEvent({
      id: 'session-42',
      kind: 'online',
      title: 'Mobility; Core',
      startsAt: '2026-12-31T14:00:00.000Z',
      sequence: 2,
      status: 'cancelled',
      roster: [{ id: 'u1', name: 'Secret Trainee Name', status: 'booked' }],
    });
    const ics1 = buildCalendarIcs([original], {
      now: new Date('2026-12-30T00:00:00.000Z'),
      timeZone: 'Asia/Kolkata',
      appOrigin: 'https://geez.example.test',
    });
    const ics2 = buildCalendarIcs([rescheduled], {
      now: new Date('2026-12-30T01:00:00.000Z'),
      timeZone: 'Asia/Kolkata',
      appOrigin: 'https://geez.example.test',
    });
    expect(ics1).toContain('UID:online-session-42@geezsquad');
    expect(ics2).toContain('UID:online-session-42@geezsquad');
    expect(ics1).toContain('SEQUENCE:1');
    expect(ics2).toContain('SEQUENCE:2');
    expect(ics1).toContain('STATUS:CONFIRMED');
    expect(ics2).toContain('STATUS:CANCELLED');
    const pending = buildCalendarIcs([{ ...original, viewerStatus: 'waitlisted' }]);
    expect(pending).toContain('STATUS:TENTATIVE');
    expect(pending).toContain('TRANSP:TRANSPARENT');
    expect(buildCalendarIcs([{ ...original, viewerStatus: 'cancelled' }])).toContain(
      'STATUS:CANCELLED',
    );
    expect(ics1).toContain('SUMMARY:[Online] Mobility\\; Core');
    expect(ics1).toContain('URL:https://geez.example.test/studio/session-42');
    expect(ics1).not.toContain('Secret Trainee Name');
    expect(ics1.endsWith('\r\n')).toBe(true);
    expect(calendarExportFilename('event', 'Mobility / Core!!')).toBe(
      'geez-squad-event-mobility-core.ics',
    );
  });

  it('maps demo workspace classes cleanly', () => {
    const events = onlineEventsFromWorkspace(demoData());
    expect(events.length).toBeGreaterThan(0);
    expect(events[0].kind).toBe('online');
    expect(events[0].uid).toMatch(/^online-.+@geezsquad$/);
  });
});

describe('authorized calendar server loader and routes', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.studioMemberFindMany.mockResolvedValue([]);
    mocks.traineeStudioIds.mockResolvedValue(new Set());
    mocks.classSessionFindMany.mockResolvedValue([]);
    mocks.studioClassFindMany.mockResolvedValue([]);
    mocks.userFindMany.mockResolvedValue([{ id: 'coach-1', name: 'Alex' }]);
    mocks.userFindUnique.mockResolvedValue({ name: 'Alex' });
  });

  it('returns 401 when unauthenticated', async () => {
    mocks.requireUser.mockRejectedValue(new TestApiError(401, 'Please sign in.'));
    const res1 = await calendarGet(new Request('https://geez.example.test/api/calendar'));
    const res2 = await exportGet(new Request('https://geez.example.test/api/calendar/export'));
    expect(res1.status).toBe(401);
    expect(res2.status).toBe(401);
  });

  it('rejects invalid week dates, timezones, and event keys with 400', async () => {
    mocks.requireUser.mockResolvedValue({ id: 'u1' });
    const badWeek = await calendarGet(
      new Request('https://geez.example.test/api/calendar?week=2026-02-30'),
    );
    const badTz = await calendarGet(
      new Request('https://geez.example.test/api/calendar?tz=Not/AZone'),
    );
    const badEvent = await exportGet(
      new Request('https://geez.example.test/api/calendar/export?event=bad'),
    );
    expect(badWeek.status).toBe(400);
    expect(badTz.status).toBe(400);
    expect(badEvent.status).toBe(400);
  });

  it('scopes trainee reads without leaking peer names and keeps waitlist queue order', async () => {
    mocks.studioAccess.mockResolvedValue({
      studio: { id: 'studio-a', name: 'Studio A', ownerId: 'owner-a', status: 'active' },
      admin: false,
      coach: false,
      trainee: true,
      role: 'trainee',
    });
    mocks.studioMemberFindMany.mockResolvedValue([
      {
        id: 'mem-me',
        studioId: 'studio-a',
        status: 'active',
        terms: [{ status: 'active', startsOn: '2026-12-01', endsOn: '2027-01-31' }],
      },
    ]);
    mocks.traineeStudioIds.mockResolvedValue(new Set(['studio-a']));
    mocks.classSessionFindMany.mockResolvedValue([
      {
        id: 'online-1',
        studioId: 'studio-a',
        hostId: 'coach-1',
        title: 'Live core',
        startsAt: new Date('2026-12-30T13:00:00.000Z'),
        duration: 45,
        capacity: 5,
        status: 'scheduled',
        revision: 1,
        studio: { ownerId: 'owner-a', status: 'active' },
        _count: { enrollments: 2 },
        enrollments: [
          { userId: 'u-trainee', user: { name: 'Me' } },
          { userId: 'u-other', user: { name: 'Other Classmate' } },
        ],
      },
    ]);
    mocks.studioClassFindMany.mockResolvedValue([
      {
        id: 'phys-1',
        studioId: 'studio-a',
        hostId: 'coach-1',
        title: 'Studio kettlebell',
        trainer: 'Alex',
        location: 'Main studio',
        startsAt: new Date('2026-12-30T02:00:00.000Z'),
        duration: 60,
        capacity: 1,
        status: 'scheduled',
        studio: { ownerId: 'owner-a', status: 'active' },
        bookings: [
          {
            id: 'b1',
            memberId: 'mem-other-1',
            status: 'booked',
            queueOrder: null,
            member: { name: 'Peer One' },
          },
          {
            id: 'b2',
            memberId: 'mem-other-2',
            status: 'waitlisted',
            queueOrder: 1,
            member: { name: 'Peer Two' },
          },
          {
            id: 'b3',
            memberId: 'mem-me',
            status: 'waitlisted',
            queueOrder: 2,
            member: { name: 'Me' },
          },
        ],
      },
    ]);

    const result = await readCalendarAgenda('u-trainee', {
      week: '2026-12-30',
      timeZone: 'Asia/Kolkata',
      now: new Date('2026-12-29T00:00:00.000Z'),
    });
    expect(result.events).toHaveLength(2);
    const physical = result.events.find((e) => e.kind === 'physical')!;
    const online = result.events.find((e) => e.kind === 'online')!;
    expect(physical.viewerStatus).toBe('waitlisted');
    expect(physical.waitlistPosition).toBe(2);
    expect(physical.waitlistCount).toBe(2);
    expect(physical.roster).toBeUndefined();
    expect(online.viewerStatus).toBe('enrolled');
    expect(online.roster).toBeUndefined();
    expect(JSON.stringify(result)).not.toContain('Peer One');
    expect(JSON.stringify(result)).not.toContain('Other Classmate');
  });

  it('includes queue-ordered roster for studio admins and denies foreign single-event exports', async () => {
    mocks.studioAccess.mockResolvedValue({
      studio: { id: 'studio-a', name: 'Studio A', ownerId: 'admin-a', status: 'active' },
      admin: true,
      coach: true,
      trainee: false,
      role: 'admin',
    });
    mocks.studioClassFindFirst.mockResolvedValue(null);
    await expect(
      readAuthorizedCalendarEvent('admin-a', 'physical:foreign-class'),
    ).rejects.toMatchObject({ status: 404 });

    mocks.requireUser.mockResolvedValue({ id: 'admin-a' });
    mocks.classSessionFindMany.mockResolvedValue([]);
    mocks.studioClassFindMany.mockResolvedValue([
      {
        id: 'phys-9',
        studioId: 'studio-a',
        hostId: 'coach-1',
        title: 'Mobility lab',
        trainer: 'Alex',
        location: 'Room B',
        startsAt: new Date('2026-12-30T04:00:00.000Z'),
        duration: 45,
        capacity: 1,
        status: 'scheduled',
        studio: { ownerId: 'admin-a', status: 'active' },
        bookings: [
          {
            id: 'b2',
            memberId: 'm2',
            status: 'waitlisted',
            queueOrder: 2,
            member: { name: 'Second' },
          },
          {
            id: 'b1',
            memberId: 'm1',
            status: 'booked',
            queueOrder: null,
            member: { name: 'First' },
          },
          {
            id: 'b3',
            memberId: 'm3',
            status: 'waitlisted',
            queueOrder: 1,
            member: { name: 'Queued First' },
          },
        ],
      },
    ]);

    const agenda = await readCalendarAgenda('admin-a', {
      week: '2026-12-30',
      timeZone: 'Asia/Kolkata',
      now: new Date('2026-12-29T00:00:00.000Z'),
    });
    expect(agenda.events[0].roster?.map((r) => r.name)).toEqual([
      'First',
      'Queued First',
      'Second',
    ]);

    const res = await exportGet(
      new Request('https://geez.example.test/api/calendar/export?week=2026-12-30&tz=Asia/Kolkata'),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/calendar; charset=utf-8');
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    expect(res.headers.get('X-Content-Type-Options')).toBe('nosniff');
    expect(res.headers.get('Content-Disposition')).toContain('attachment; filename="');
    const text = await res.text();
    expect(text).toContain('BEGIN:VCALENDAR');
    expect(text).toContain('UID:physical-phys-9@geezsquad');
    expect(text).not.toContain('Queued First');
  });

  it('scopes non-admin coach physical queries to their own hosted classes when not enrolled as trainee', async () => {
    mocks.studioAccess.mockResolvedValue({
      studio: { id: 'studio-a', name: 'Studio A', ownerId: 'owner-a', status: 'active' },
      admin: false,
      coach: true,
      trainee: false,
      role: 'coach',
    });
    await readCalendarAgenda('coach-1', {
      week: '2026-12-30',
      timeZone: 'Asia/Kolkata',
      now: new Date('2026-12-29T00:00:00.000Z'),
    });
    expect(mocks.studioClassFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          studioId: 'studio-a',
          hostId: 'coach-1',
        }),
      }),
    );
  });
});
