import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { requireStudio } from '@/lib/studio-access';
import { requireMemberCoaching } from '@/lib/studio-floor-access';
import { studioCheckInCode } from '@/lib/studio-check-in';
import {
  floorExerciseSchema,
  mobilityScore,
  parseMobilityScores,
  studioDay,
  studioFloorCommandSchema,
  type FloorExercise,
} from '@/lib/studio-floor';

const noStore = { 'Cache-Control': 'private, no-store' };

function parseExercises(value: unknown): FloorExercise[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = floorExerciseSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * Coach view of the studio floor. Without `memberId`: the members the actor coaches, with
 * their latest mobility score and floor session, who checked in today, and today's
 * front-desk code. With `memberId`: that member's assessments and floor sessions.
 */
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const memberId = new URL(request.url).searchParams.get('memberId');
    const today = studioDay(new Date());
    return await db.$transaction(async (tx) => {
      if (memberId) {
        if (memberId.length > 100) throw new ApiError(400, 'Choose a member.');
        const { member } = await requireMemberCoaching(actor.id, memberId, tx);
        const [assessments, sessions, attendance] = await Promise.all([
          tx.mobilityAssessment.findMany({
            where: { memberId: member.id },
            orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
            take: 12,
            select: { id: true, assessedOn: true, scores: true, total: true, note: true },
          }),
          tx.studioSession.findMany({
            where: { memberId: member.id },
            orderBy: [{ date: 'desc' }, { startedAt: 'desc' }],
            take: 30,
            select: {
              id: true,
              date: true,
              focus: true,
              exercises: true,
              energy: true,
              note: true,
              startedAt: true,
              endedAt: true,
            },
          }),
          tx.studioAttendance.findMany({
            where: { memberId: member.id, date: { gte: dateDaysAgo(today, 180) } },
            select: { date: true },
          }),
        ]);
        return NextResponse.json(
          {
            member,
            assessments: assessments.map((row) => ({
              ...row,
              scores: parseMobilityScores(row.scores),
            })),
            sessions: sessions.map((row) => ({
              ...row,
              exercises: parseExercises(row.exercises),
              startedAt: row.startedAt.toISOString(),
              endedAt: row.endedAt?.toISOString() ?? null,
            })),
            attendance: attendance.map((row) => row.date),
          },
          { headers: noStore },
        );
      }
      const access = await requireStudio(actor.id, 'coach', undefined, tx);
      const members = await tx.studioMember.findMany({
        where: {
          studioId: access.studio.id,
          status: 'active',
          ...(access.admin ? {} : { primaryCoach: { coachId: actor.id } }),
        },
        orderBy: { name: 'asc' },
        take: 300,
        select: { id: true, name: true, goal: true, userId: true },
      });
      const ids = members.map((member) => member.id);
      const [latestScores, latestSessions, todayVisits] = await Promise.all([
        tx.mobilityAssessment.findMany({
          where: { memberId: { in: ids } },
          orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
          distinct: ['memberId'],
          select: { memberId: true, total: true, assessedOn: true },
        }),
        tx.studioSession.findMany({
          where: { memberId: { in: ids } },
          orderBy: [{ date: 'desc' }, { startedAt: 'desc' }],
          distinct: ['memberId'],
          select: { memberId: true, date: true, focus: true },
        }),
        tx.studioAttendance.findMany({
          where: { studioId: access.studio.id, date: today, memberId: { in: ids } },
          select: { memberId: true, createdAt: true },
        }),
      ]);
      const secret = process.env.BETTER_AUTH_SECRET;
      return NextResponse.json(
        {
          today,
          checkInCode: secret ? studioCheckInCode(secret, access.studio.id, today) : null,
          members: members.map((member) => ({
            id: member.id,
            name: member.name,
            goal: member.goal,
            hasAccount: !!member.userId,
            mobility: latestScores.find((row) => row.memberId === member.id) ?? null,
            lastSession: latestSessions.find((row) => row.memberId === member.id) ?? null,
            checkedInAt:
              todayVisits.find((row) => row.memberId === member.id)?.createdAt.toISOString() ??
              null,
          })),
        },
        { headers: noStore },
      );
    });
  } catch (e) {
    return safeError(e);
  }
}

function dateDaysAgo(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

async function post(request: Request) {
  try {
    const actor = await requireUser();
    const command = studioFloorCommandSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'studio-floor', 60);
    const today = studioDay(new Date());
    const day = command.action === 'assess' ? command.assessedOn : command.date;
    if (day > today || day < dateDaysAgo(today, 30))
      throw new ApiError(400, 'Log a date within the last 30 days.');
    const result = await db.$transaction(
      async (tx) => {
        const { access, member } = await requireMemberCoaching(actor.id, command.memberId, tx);
        if (command.action === 'assess') {
          const total = mobilityScore(command.scores);
          const created = await tx.mobilityAssessment.create({
            data: {
              studioId: access.studio.id,
              memberId: member.id,
              coachId: actor.id,
              assessedOn: command.assessedOn,
              scores: command.scores,
              total,
              note: command.note,
            },
            select: { id: true, total: true },
          });
          await tx.auditEvent.create({
            data: { actorId: actor.id, targetId: member.id, action: 'studioFloor.assess' },
          });
          return created;
        }
        const existing = await tx.studioSession.findUnique({
          where: { id: command.id },
          select: { memberId: true, studioId: true },
        });
        if (existing && (existing.memberId !== member.id || existing.studioId !== access.studio.id))
          throw new ApiError(404, 'This session is not available.');
        const data = {
          date: command.date,
          startedAt: new Date(command.startedAt),
          endedAt: command.endedAt ? new Date(command.endedAt) : null,
          focus: command.focus,
          exercises: command.exercises,
          energy: command.energy,
          note: command.note,
        };
        const saved = await tx.studioSession.upsert({
          where: { id: command.id },
          create: {
            id: command.id,
            studioId: access.studio.id,
            memberId: member.id,
            coachId: actor.id,
            ...data,
          },
          update: data,
          select: { id: true },
        });
        // A floor session is a studio visit: it lands on the attendance register too.
        await tx.studioAttendance.upsert({
          where: { memberId_date: { memberId: member.id, date: command.date } },
          create: { studioId: access.studio.id, memberId: member.id, date: command.date },
          update: {},
        });
        await tx.auditEvent.create({
          data: { actorId: actor.id, targetId: member.id, action: 'studioFloor.session' },
        });
        return saved;
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/studio-floor', get);
export const POST = loggedRoute('/api/studio-floor', post);
