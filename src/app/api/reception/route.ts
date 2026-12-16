import { NextResponse } from 'next/server';
import { z } from 'zod';
import type { Prisma } from '@prisma/client';
import { db, isSqliteDatabase } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { requireUser, ApiError, safeError, readJson, rateLimit } from '@/lib/security';
import { studioToday } from '@/lib/studio-operations';
import { changeBooking } from '@/lib/studio-bookings';
import { writeMetrics } from '@/lib/metrics-write';

async function desk(tx: Prisma.TransactionClient, userId: string) {
  const staff = await tx.studioStaff.findUnique({
    where: { receptionId: userId, status: 'active', studio: { status: 'active' } },
    select: {
      studioId: true,
      manageBookings: true,
      email: true,
      receptionist: { select: { email: true, emailVerified: true } },
    },
  });
  if (!staff?.receptionist?.emailVerified || staff.email !== staff.receptionist.email)
    throw new ApiError(403, 'Reception access is unavailable.');
  return staff;
}

export const GET = loggedRoute('/api/reception', async (request) => {
  try {
    const actor = await requireUser();
    const query = new URL(request.url).searchParams.get('q')?.trim().slice(0, 100) ?? '';
    const today = studioToday();
    const result = await db.$transaction(async (tx) => {
      const { studioId, manageBookings } = await desk(tx, actor.id);
      const visits = await tx.studioAttendance.count({ where: { studioId, date: today } });
      const members = await tx.studioMember.findMany({
        where: {
          studioId,
          status: 'active',
          ...(query
            ? {
                OR: [
                  {
                    name: {
                      contains: query,
                      ...(isSqliteDatabase() ? {} : { mode: 'insensitive' as const }),
                    },
                  },
                  { phone: { endsWith: query } },
                ],
              }
            : { attendance: { some: { date: today } } }),
        },
        select: {
          id: true,
          name: true,
          phone: true,
          terms: {
            where: { studioId, status: 'active', startsOn: { lte: today }, endsOn: { gte: today } },
            select: { endsOn: true },
            take: 1,
          },
          attendance: { where: { studioId, date: today }, select: { createdAt: true } },
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        take: 31,
      });
      const classes = manageBookings
        ? await tx.studioClass.findMany({
            where: { studioId, status: 'scheduled', startsAt: { gt: new Date() } },
            orderBy: { startsAt: 'asc' },
            take: 50,
            select: {
              id: true,
              title: true,
              startsAt: true,
              capacity: true,
              _count: { select: { bookings: { where: { status: 'booked' } } } },
              bookings: {
                where: {
                  memberId: { in: members.map((m) => m.id) },
                  status: { in: ['waitlisted', 'booked'] },
                },
                select: { memberId: true, status: true },
              },
            },
          })
        : [];
      return {
        visits,
        today,
        manageBookings,
        more: members.length > 30,
        members: members.slice(0, 30).map((m) => ({
          id: m.id,
          name: m.name,
          suffix: m.phone.slice(-4),
          endsOn: m.terms[0]?.endsOn ?? null,
          visited: !!m.attendance.length,
        })),
        classes: classes.map((c) => ({
          id: c.id,
          title: c.title,
          startsAt: c.startsAt,
          seats: c.capacity - c._count.bookings,
          bookings: c.bookings,
        })),
      };
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return safeError(e);
  }
});

const id = z.string().min(1).max(100);
const command = z.discriminatedUnion('action', [
  z.object({ action: z.literal('visit'), memberId: id }).strict(),
  z
    .object({
      action: z.literal('booking'),
      memberId: id,
      classId: id,
      status: z.enum(['booked', 'waitlisted', 'cancelled']),
    })
    .strict(),
]);
export const POST = loggedRoute('/api/reception', async (request) => {
  try {
    const actor = await requireUser();
    const c = command.parse(await readJson(request));
    await rateLimit(actor.id, 'reception', 90);
    await writeMetrics(
      () =>
        db.$transaction(
          async (tx) => {
            const { studioId, manageBookings } = await desk(tx, actor.id);
            if (c.action === 'booking') {
              if (!manageBookings) throw new ApiError(403, 'Booking access is required.');
              await changeBooking(tx, studioId, c.memberId, c.classId, c.status, actor.id);
              return;
            }
            const date = studioToday();
            const member = await tx.studioMember.findFirst({
              where: {
                id: c.memberId,
                studioId,
                status: 'active',
                terms: {
                  some: {
                    studioId,
                    status: 'active',
                    startsOn: { lte: date },
                    endsOn: { gte: date },
                  },
                },
              },
              select: { id: true },
            });
            if (!member) throw new ApiError(409, 'An active membership is required for a visit.');
            const visit = await tx.studioAttendance.upsert({
              where: { memberId_date: { memberId: c.memberId, date } },
              create: { studioId, memberId: c.memberId, date },
              update: {},
            });
            await tx.auditEvent.create({
              data: { actorId: actor.id, targetId: visit.id, action: 'reception.visit' },
            });
          },
          { isolationLevel: 'Serializable' },
        ),
      isSqliteDatabase(),
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return safeError(e);
  }
});
