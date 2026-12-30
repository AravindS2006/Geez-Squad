import 'server-only';
import type { Prisma } from '@prisma/client';
import { classOverlap, studioToday } from './studio-operations';
import { ApiError } from './security';

export const UNAVAILABLE_STAFF_STATES = ['On leave', 'Absent'] as const;

export type HostAvailabilityOptions = {
  /** Exclude this live ClassSession when editing it so it does not collide with itself. */
  excludeClassId?: string;
  /** Exclude this physical StudioClass when editing it. */
  excludeStudioClassId?: string;
  /** Studio owner account ID, used to match legacy rows saved with hostId = null. */
  ownerId?: string;
  /** When creating a weekly series, note that no sessions were saved on conflict. */
  series?: boolean;
};

/** Studio calendar dates (IST) touched by a session starting at `startsAt`. */
export function hostUnavailableDates(startsAt: string, duration = 0): string[] {
  const startMs = Date.parse(startsAt);
  const startDay = studioToday(new Date(startMs));
  if (duration <= 0) return [startDay];
  const endDay = studioToday(new Date(startMs + duration * 60000 - 1));
  return endDay === startDay ? [startDay] : [startDay, endDay];
}

/**
 * Reject scheduling when the host's active studio staff record (linked by `receptionId`
 * or matching email in the same studio) is marked `On leave` or `Absent` on a session day.
 */
export async function requireHostNotOnLeave(
  tx: Prisma.TransactionClient,
  studioId: string,
  hostId: string,
  startsAt: string,
  duration = 0,
  options: Pick<HostAvailabilityOptions, 'series'> = {},
) {
  const dates = hostUnavailableDates(startsAt, duration);
  const user = await tx.user.findUnique({
    where: { id: hostId },
    select: { email: true },
  });
  const trimmed = user?.email?.trim() ?? '';
  const emails = trimmed ? [...new Set([trimmed, trimmed.toLowerCase()])] : [];
  const leaveDay = await tx.staffDay.findFirst({
    where: {
      date: { in: dates },
      status: { in: [...UNAVAILABLE_STAFF_STATES] },
      staff: {
        studioId,
        status: 'active',
        OR: [{ receptionId: hostId }, ...(emails.length ? [{ email: { in: emails } }] : [])],
      },
    },
    include: { staff: { select: { name: true } } },
    orderBy: { date: 'asc' },
  });
  if (leaveDay) {
    const stateLabel = leaveDay.status === 'On leave' ? 'on leave' : 'absent';
    const suffix = options.series ? ' No sessions in the series were saved.' : '';
    throw new ApiError(
      409,
      `This host (${leaveDay.staff.name}) is marked ${stateLabel} on ${leaveDay.date}. Choose another date or host.${suffix}`,
    );
  }
}

export async function requirePhysicalClassAvailability(
  tx: Prisma.TransactionClient,
  studioId: string,
  hostId: string,
  startsAt: string,
  duration: number,
  options: HostAvailabilityOptions = {},
) {
  const startMs = Date.parse(startsAt);
  const hostFilter =
    options.ownerId && hostId === options.ownerId
      ? { OR: [{ hostId }, { hostId: null }] }
      : { hostId };
  // Physical classes run up to 240 min; live sessions up to 120 min.
  const window = {
    gt: new Date(startMs - 240 * 60000),
    lt: new Date(startMs + duration * 60000),
  };
  const suffix = options.series ? ' No sessions in the series were saved.' : '';
  const candidates = await tx.studioClass.findMany({
    where: {
      studioId,
      ...hostFilter,
      status: 'scheduled',
      ...(options.excludeStudioClassId ? { id: { not: options.excludeStudioClassId } } : {}),
      startsAt: window,
    },
  });
  const clash = candidates.find((item) => classOverlap({ startsAt, duration }, item));
  // Name the studio class, so the coach can see why: its host (not the free-text trainer
  // name) is the person whose calendar it blocks.
  if (clash)
    throw new ApiError(
      409,
      `This host is already hosting the studio class "${clash.title}" at ${studioTimeLabel(clash.startsAt)} (${clash.duration} min). Choose another time or host, or change that class's host in Studio schedule.${suffix}`,
    );
  const onlineCandidates = await tx.classSession.findMany({
    where: {
      studioId,
      ...hostFilter,
      status: { in: ['scheduled', 'live'] },
      ...(options.excludeClassId ? { id: { not: options.excludeClassId } } : {}),
      startsAt: window,
    },
  });
  const onlineClash = onlineCandidates.find((item) => classOverlap({ startsAt, duration }, item));
  if (onlineClash)
    throw new ApiError(
      409,
      `This host is already hosting the live session "${onlineClash.title}" at ${studioTimeLabel(onlineClash.startsAt)} (${onlineClash.duration} min). Choose another time or host.${suffix}`,
    );
}

/** Combined leave and class overlap checks for scheduling or editing a live session. */
export async function requireHostAvailability(
  tx: Prisma.TransactionClient,
  studioId: string,
  hostId: string,
  startsAt: string,
  duration: number,
  options: HostAvailabilityOptions = {},
) {
  await requireHostNotOnLeave(tx, studioId, hostId, startsAt, duration, options);
  await requirePhysicalClassAvailability(tx, studioId, hostId, startsAt, duration, options);
}

function studioTimeLabel(value: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(value);
}
