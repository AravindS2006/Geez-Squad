import 'server-only';
import type { Prisma } from '@prisma/client';
import { ApiError } from './security';
import { studioToday } from './studio-operations';

export async function changeBooking(
  tx: Prisma.TransactionClient,
  studioId: string,
  memberId: string,
  classId: string,
  status: 'booked' | 'waitlisted' | 'cancelled',
  actorId: string,
) {
  const item = await tx.studioClass.findFirst({
    where: { id: classId, studioId },
    include: {
      bookings: {
        where: { status: { in: ['booked', 'waitlisted'] } },
        select: { status: true, queueOrder: true },
      },
    },
  });
  if (!item || item.status !== 'scheduled' || item.startsAt <= new Date())
    throw new ApiError(409, 'Only upcoming scheduled classes accept booking changes.');
  const member = await tx.studioMember.findFirst({ where: { id: memberId, studioId } });
  if (!member) throw new ApiError(404, 'This member is not available.');
  const previous = await tx.studioBooking.findUnique({
    where: { classId_memberId: { classId, memberId } },
  });
  if (previous?.status === status) return previous;
  let queueOrder: number | null = null;
  if (status !== 'cancelled') {
    if (previous?.status === 'booked') return previous;
    const date = studioToday(item.startsAt);
    if (
      member.status !== 'active' ||
      !(await tx.memberTerm.findFirst({
        where: {
          studioId,
          memberId,
          status: 'active',
          startsOn: { lte: date },
          endsOn: { gte: date },
        },
      }))
    )
      throw new ApiError(
        409,
        'An active membership on the class date is required.',
        'MEMBERSHIP_REQUIRED',
      );
    const full = item.bookings.filter((row) => row.status === 'booked').length >= item.capacity;
    if (status === 'waitlisted') {
      if (!full) throw new ApiError(409, 'A place is now open. Refresh to book it.');
      queueOrder = item.bookings.reduce((max, row) => Math.max(max, row.queueOrder ?? 0), 0) + 1;
    } else if (full) throw new ApiError(409, 'This class is full.', 'CLASS_FULL');
  } else if (!previous) throw new ApiError(404, 'Booking not found.');
  const booking = await tx.studioBooking.upsert({
    where: { classId_memberId: { classId, memberId } },
    create: { classId, memberId, status, queueOrder },
    update: { status, queueOrder },
  });
  await tx.auditEvent.create({
    data: { actorId, action: `booking.${status}`, targetId: booking.id },
  });
  if (status === 'cancelled' && previous?.status === 'booked') await promoteWaitlist(tx, classId);
  return booking;
}

// Called inside the same serializable transaction that releases a seat or edits a class.
export async function promoteWaitlist(tx: Prisma.TransactionClient, classId: string) {
  const item = await tx.studioClass.findUnique({
    where: { id: classId },
    include: { _count: { select: { bookings: { where: { status: 'booked' } } } } },
  });
  if (!item || item.status !== 'scheduled' || item.startsAt <= new Date()) return;
  const date = studioToday(item.startsAt);
  const queue = await tx.studioBooking.findMany({
    where: { classId, status: 'waitlisted' },
    orderBy: [{ queueOrder: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      member: {
        select: {
          status: true,
          studioId: true,
          terms: {
            where: {
              studioId: item.studioId,
              status: 'active',
              startsOn: { lte: date },
              endsOn: { gte: date },
            },
            select: { id: true },
            take: 1,
          },
        },
      },
    },
  });
  let seats = item.capacity - item._count.bookings;
  for (const row of queue) {
    const eligible =
      row.member.studioId === item.studioId &&
      row.member.status === 'active' &&
      row.member.terms.length > 0;
    if (eligible && seats <= 0) continue;
    if (eligible) seats--;
    await tx.studioBooking.update({
      where: { id: row.id },
      data: { status: eligible ? 'booked' : 'cancelled', queueOrder: null },
    });
    await tx.auditEvent.create({
      data: {
        actorId: 'system:waitlist',
        action: eligible ? 'booking.promoted' : 'booking.membershipInvalidated',
        targetId: row.id,
      },
    });
  }
}
