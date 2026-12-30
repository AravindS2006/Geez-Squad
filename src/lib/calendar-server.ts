import 'server-only';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { ApiError } from './security';
import { classPermissionView, studioAccess, traineeStudioIds } from './studio-access';
import { studioToday } from './studio-operations';
import {
  calendarEventKey,
  calendarEventUid,
  eventOverlapsWeek,
  normalizeEventStatus,
  parseEventKey,
  sortWaitlistQueue,
  weekDays,
  weekQueryBounds,
  zoneDayKey,
  type CalendarEvent,
  type CalendarEventKind,
  type CalendarResponse,
} from './calendar';

export const MAX_CALENDAR_EVENTS = 200;
const MAX_MEMBER_STUDIOS = 20;
const MAX_TERMS = 50;
const UPCOMING_DAYS = 90;
const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_CLASS_LOOKBACK_MS = 240 * MINUTE_MS;

type Access = Awaited<ReturnType<typeof studioAccess>>;

type MemberRecord = {
  id: string;
  studioId: string;
  status: string;
  terms: { status: string; startsOn: string; endsOn: string }[];
};

export type CalendarQueryOptions = {
  week?: string;
  timeZone: string;
  kind?: 'all' | CalendarEventKind;
  scope?: 'week' | 'upcoming';
  now?: Date;
};

function onlineScopeWhere(userId: string, access: Access): Prisma.ClassSessionWhereInput {
  if (access?.admin) return { studioId: access.studio.id };
  const clauses: Prisma.ClassSessionWhereInput[] = [
    { enrollments: { some: { userId } }, studio: { status: 'active' } },
  ];
  if (access?.coach) {
    clauses.unshift({ studioId: access.studio.id, hostId: userId });
  }
  return clauses.length === 1 ? clauses[0] : { OR: clauses };
}

function physicalScopeWhere(
  userId: string,
  access: Access,
  traineeStudios: Set<string>,
  memberIds: string[],
  now: Date,
): Prisma.StudioClassWhereInput | null {
  if (access?.admin) return { studioId: access.studio.id };
  const clauses: Prisma.StudioClassWhereInput[] = [];
  if (access?.coach) {
    clauses.push({ studioId: access.studio.id, hostId: userId });
  }
  if (traineeStudios.size > 0) {
    const memberFilter: Prisma.StudioClassWhereInput[] = [
      { status: 'scheduled', startsAt: { gt: now } },
    ];
    if (memberIds.length > 0) {
      memberFilter.push({ bookings: { some: { memberId: { in: memberIds } } } });
    }
    clauses.push({
      studioId: { in: [...traineeStudios] },
      studio: { status: 'active' },
      OR: memberFilter,
    });
  }
  if (!clauses.length) return null;
  return clauses.length === 1 ? clauses[0] : { OR: clauses };
}

async function loadViewerContext(userId: string) {
  const [access, memberRows] = await Promise.all([
    studioAccess(userId),
    db.studioMember.findMany({
      where: { userId },
      select: {
        id: true,
        studioId: true,
        status: true,
        terms: {
          where: { status: 'active' },
          select: { status: true, startsOn: true, endsOn: true },
          orderBy: { endsOn: 'desc' },
          take: MAX_TERMS,
        },
      },
      orderBy: { createdAt: 'asc' },
      take: MAX_MEMBER_STUDIOS,
    }),
  ]);
  const traineeStudios = await traineeStudioIds(
    userId,
    memberRows.map((row) => row.studioId),
  );
  const memberByStudio = new Map<string, MemberRecord>();
  for (const row of memberRows) {
    if (!memberByStudio.has(row.studioId)) memberByStudio.set(row.studioId, row);
  }
  return {
    access,
    traineeStudios,
    memberByStudio,
    memberIds: memberRows.map((row) => row.id),
  };
}

const onlineSelect = {
  id: true,
  studioId: true,
  hostId: true,
  title: true,
  startsAt: true,
  duration: true,
  capacity: true,
  status: true,
  revision: true,
  studio: { select: { ownerId: true, status: true } },
  _count: { select: { enrollments: true } },
  enrollments: {
    select: { userId: true, user: { select: { name: true } } },
    orderBy: { createdAt: 'asc' as const },
  },
} satisfies Prisma.ClassSessionSelect;

type OnlineRow = Prisma.ClassSessionGetPayload<{ select: typeof onlineSelect }>;

const physicalSelect = {
  id: true,
  studioId: true,
  hostId: true,
  title: true,
  trainer: true,
  location: true,
  startsAt: true,
  duration: true,
  capacity: true,
  status: true,
  studio: { select: { ownerId: true, status: true } },
  bookings: {
    where: { status: { in: ['booked', 'waitlisted', 'cancelled'] } },
    orderBy: [{ queueOrder: 'asc' as const }, { id: 'asc' as const }],
    select: {
      id: true,
      memberId: true,
      status: true,
      queueOrder: true,
      member: { select: { name: true } },
    },
  },
} satisfies Prisma.StudioClassSelect;

type PhysicalRow = Prisma.StudioClassGetPayload<{ select: typeof physicalSelect }>;

function mapOnlineRow(
  row: OnlineRow,
  hostName: string,
  userId: string,
  access: Access,
): CalendarEvent {
  const permissions = classPermissionView(row, userId, access, []);
  const enrolled = row.enrollments.some((entry) => entry.userId === userId);
  const startMs = row.startsAt.getTime();
  return {
    key: calendarEventKey('online', row.id),
    id: row.id,
    kind: 'online',
    uid: calendarEventUid('online', row.id),
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    duration: row.duration,
    endsAt: new Date(startMs + row.duration * MINUTE_MS).toISOString(),
    status: normalizeEventStatus(row.status),
    hostId: permissions.hostId,
    hostName,
    location: 'Online live room',
    capacity: row.capacity,
    bookedCount: row._count.enrollments,
    waitlistCount: 0,
    viewerStatus: permissions.canManage ? 'hosting' : enrolled ? 'enrolled' : null,
    waitlistPosition: null,
    canOpenRoom: permissions.canManage || enrolled,
    canManage: permissions.canManage,
    eligibleToBook: false,
    sequence: Math.max(0, Math.floor(row.revision)),
    ...(permissions.canManage
      ? {
          roster: row.enrollments.map((entry) => ({
            id: entry.userId,
            name: entry.user.name,
            status: 'booked' as const,
          })),
        }
      : {}),
  };
}

function mapPhysicalRow(
  row: PhysicalRow,
  userId: string,
  access: Access,
  traineeStudios: Set<string>,
  memberByStudio: Map<string, MemberRecord>,
  now: Date,
): CalendarEvent {
  const permissions = classPermissionView(row, userId, access, []);
  const booked = row.bookings.filter((entry) => entry.status === 'booked');
  const waiting = sortWaitlistQueue(row.bookings.filter((entry) => entry.status === 'waitlisted'));
  const member = memberByStudio.get(row.studioId);
  const ownBooking = member ? row.bookings.find((entry) => entry.memberId === member.id) : null;
  const waitlistIndex = member ? waiting.findIndex((entry) => entry.memberId === member.id) : -1;
  const date = studioToday(row.startsAt);
  const eligibleToBook = Boolean(
    row.status === 'scheduled' &&
    row.startsAt.getTime() > now.getTime() &&
    member &&
    member.status === 'active' &&
    traineeStudios.has(row.studioId) &&
    member.terms.some(
      (term) => term.status === 'active' && term.startsOn <= date && term.endsOn >= date,
    ),
  );
  const viewerStatus =
    ownBooking?.status === 'booked'
      ? 'booked'
      : ownBooking?.status === 'waitlisted'
        ? 'waitlisted'
        : ownBooking?.status === 'cancelled'
          ? 'cancelled'
          : permissions.canManage && permissions.hostId === userId
            ? 'hosting'
            : null;
  const startMs = row.startsAt.getTime();
  return {
    key: calendarEventKey('physical', row.id),
    id: row.id,
    kind: 'physical',
    uid: calendarEventUid('physical', row.id),
    title: row.title,
    startsAt: row.startsAt.toISOString(),
    duration: row.duration,
    endsAt: new Date(startMs + row.duration * MINUTE_MS).toISOString(),
    status: normalizeEventStatus(row.status),
    hostId: permissions.hostId,
    hostName: row.trainer,
    location: row.location,
    capacity: row.capacity,
    bookedCount: booked.length,
    waitlistCount: waiting.length,
    viewerStatus,
    waitlistPosition: waitlistIndex >= 0 ? waitlistIndex + 1 : null,
    canOpenRoom: false,
    canManage: permissions.canManage,
    eligibleToBook,
    sequence: 0,
    ...(permissions.canManage
      ? {
          roster: [
            ...booked.map((entry) => ({
              id: entry.id,
              name: entry.member.name,
              status: 'booked' as const,
            })),
            ...waiting.map((entry) => ({
              id: entry.id,
              name: entry.member.name,
              status: 'waitlisted' as const,
              queueOrder: entry.queueOrder ?? null,
            })),
          ],
        }
      : {}),
  };
}

/**
 * Load unified physical + online calendar events strictly scoped to what `userId` may
 * view. Peer member/trainee names are included only when `canManage` is true; private
 * notes, contact details, check-ins, metrics, and nutrition are never queried.
 */
export async function readCalendarAgenda(
  userId: string,
  options: CalendarQueryOptions,
): Promise<CalendarResponse> {
  const now = options.now ?? new Date();
  const scope = options.scope ?? 'week';
  const kind = options.kind ?? 'all';
  const anchorDay = options.week ?? zoneDayKey(now, options.timeZone);
  const days = weekDays(anchorDay);
  const bounds =
    scope === 'upcoming'
      ? { from: now, to: new Date(now.getTime() + UPCOMING_DAYS * DAY_MS) }
      : weekQueryBounds(anchorDay);
  const startFilter = {
    gt: new Date(bounds.from.getTime() - MAX_CLASS_LOOKBACK_MS),
    lt: bounds.to,
  };

  const { access, traineeStudios, memberByStudio, memberIds } = await loadViewerContext(userId);
  const physicalWhere =
    kind === 'online' ? null : physicalScopeWhere(userId, access, traineeStudios, memberIds, now);
  const fetchOnline = kind !== 'physical';

  const [onlineRows, physicalRows] = await Promise.all([
    fetchOnline
      ? db.classSession.findMany({
          where: { ...onlineScopeWhere(userId, access), startsAt: startFilter },
          select: onlineSelect,
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
          take: MAX_CALENDAR_EVENTS + 1,
        })
      : [],
    physicalWhere
      ? db.studioClass.findMany({
          where: { ...physicalWhere, startsAt: startFilter },
          select: physicalSelect,
          orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
          take: MAX_CALENDAR_EVENTS + 1,
        })
      : [],
  ]);

  const truncated =
    onlineRows.length > MAX_CALENDAR_EVENTS || physicalRows.length > MAX_CALENDAR_EVENTS;
  const boundedOnline = onlineRows.slice(0, MAX_CALENDAR_EVENTS);
  const boundedPhysical = physicalRows.slice(0, MAX_CALENDAR_EVENTS);

  const hostIds = [
    ...new Set(boundedOnline.map((row) => row.hostId ?? row.studio.ownerId).filter(Boolean)),
  ];
  const hosts = hostIds.length
    ? await db.user.findMany({
        where: { id: { in: hostIds } },
        select: { id: true, name: true },
      })
    : [];
  const hostNames = new Map(hosts.map((host) => [host.id, host.name]));

  const events: CalendarEvent[] = [
    ...boundedOnline.map((row) =>
      mapOnlineRow(
        row,
        hostNames.get(row.hostId ?? row.studio.ownerId) ?? 'Studio coach',
        userId,
        access,
      ),
    ),
    ...boundedPhysical.map((row) =>
      mapPhysicalRow(row, userId, access, traineeStudios, memberByStudio, now),
    ),
  ]
    .filter((event) =>
      scope === 'upcoming'
        ? Date.parse(event.endsAt) > now.getTime()
        : eventOverlapsWeek(event, days, options.timeZone),
    )
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.key.localeCompare(b.key));

  return {
    weekStart: scope === 'upcoming' ? zoneDayKey(now, options.timeZone) : days[0],
    weekEnd: scope === 'upcoming' ? zoneDayKey(bounds.to, options.timeZone) : days[days.length - 1],
    timeZone: options.timeZone,
    role: access?.role ?? 'trainee',
    events,
    truncated,
  };
}

/**
 * Load one authorized online or physical event for single-event `.ics` export.
 * Returns 404 when the record does not exist or is outside the caller's scope.
 */
export async function readAuthorizedCalendarEvent(
  userId: string,
  eventKey: string,
  now = new Date(),
): Promise<CalendarEvent> {
  const parsed = parseEventKey(eventKey);
  if (!parsed) throw new ApiError(400, 'Invalid calendar event reference.');
  const { access, traineeStudios, memberByStudio, memberIds } = await loadViewerContext(userId);
  if (parsed.kind === 'online') {
    const row = await db.classSession.findFirst({
      where: { AND: [{ id: parsed.id }, onlineScopeWhere(userId, access)] },
      select: onlineSelect,
    });
    if (!row) throw new ApiError(404, 'This event is not available.');
    const hostId = row.hostId ?? row.studio.ownerId;
    const host = await db.user.findUnique({ where: { id: hostId }, select: { name: true } });
    return mapOnlineRow(row, host?.name ?? 'Studio coach', userId, access);
  }
  const physicalWhere = physicalScopeWhere(userId, access, traineeStudios, memberIds, now);
  if (!physicalWhere) throw new ApiError(404, 'This event is not available.');
  const row = await db.studioClass.findFirst({
    where: { AND: [{ id: parsed.id }, physicalWhere] },
    select: physicalSelect,
  });
  if (!row) throw new ApiError(404, 'This event is not available.');
  return mapPhysicalRow(row, userId, access, traineeStudios, memberByStudio, now);
}
