import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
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
        const [assessments, sessions, attendance, nutrition] = await Promise.all([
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
              mode: true,
              bodyweightKg: true,
            },
          }),
          tx.studioAttendance.findMany({
            where: { memberId: member.id, date: { gte: dateDaysAgo(today, 180) } },
            select: { date: true },
          }),
          memberNutrition(tx, member.userId, today),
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
            // The latest body weight the coach may see: logged in a session or a check-in.
            bodyweightKg:
              sessions.find((row) => row.bodyweightKg)?.bodyweightKg ?? nutrition.checkInWeight,
            nutrition: nutrition.view,
          },
          { headers: noStore },
        );
      }
      const access = await requireStudio(actor.id, 'coach', undefined, tx);
      const members = await tx.studioMember.findMany({
        where: {
          studioId: access.studio.id,
          status: 'active',
          OR: [
            { userId: null },
            {
              user: {
                NOT: {
                  studioRoles: {
                    some: {
                      studioId: access.studio.id,
                      role: 'trainee',
                      status: { not: 'active' },
                    },
                  },
                },
              },
            },
          ],
          ...(access.admin ? {} : { primaryCoach: { coachId: actor.id } }),
        },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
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
          select: { memberId: true, date: true, focus: true, mode: true },
        }),
        tx.studioAttendance.findMany({
          where: { studioId: access.studio.id, date: today, memberId: { in: ids } },
          select: { memberId: true, createdAt: true },
        }),
      ]);
      const scoresByMember = new Map(latestScores.map((row) => [row.memberId, row]));
      const sessionsByMember = new Map(latestSessions.map((row) => [row.memberId, row]));
      const visitsByMember = new Map(
        todayVisits.map((row) => [row.memberId, row.createdAt.toISOString()]),
      );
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
            mobility: scoresByMember.get(member.id) ?? null,
            lastSession: sessionsByMember.get(member.id) ?? null,
            checkedInAt: visitsByMember.get(member.id) ?? null,
          })),
        },
        { headers: noStore },
      );
    });
  } catch (e) {
    return safeError(e);
  }
}

/**
 * What the coach logbook shows about a member's food: meals any coach logged (always, by the
 * studio's rule that coaches can log food for their members) and, only when the member shares
 * their journal, their own entries and targets. Seven days, newest first.
 */
async function memberNutrition(tx: Prisma.TransactionClient, userId: string | null, today: string) {
  if (!userId) return { view: null, checkInWeight: null };
  const [profile, checkIn] = await Promise.all([
    tx.nutritionProfile.findUnique({
      where: { userId },
      select: { shareWithCoach: true, calories: true, protein: true },
    }),
    tx.checkIn.findFirst({
      where: { userId, bodyweightKg: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { bodyweightKg: true },
    }),
  ]);
  const shared = !!profile?.shareWithCoach;
  const entries = await tx.nutritionEntry.findMany({
    where: {
      userId,
      date: { gte: dateDaysAgo(today, 6), lte: today },
      ...(shared ? {} : { loggedById: { not: null } }),
    },
    orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
    take: 300,
    select: {
      id: true,
      date: true,
      meal: true,
      description: true,
      calories: true,
      protein: true,
      carbs: true,
      fat: true,
      waterMl: true,
      loggedById: true,
    },
  });
  return {
    view: {
      shared,
      target: shared
        ? { calories: profile?.calories ?? null, protein: profile?.protein ?? null }
        : null,
      entries: entries.map(({ loggedById, ...entry }) => ({ ...entry, byCoach: !!loggedById })),
    },
    checkInWeight: checkIn?.bodyweightKg ?? null,
  };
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
    const day =
      command.action === 'assess'
        ? command.assessedOn
        : command.action === 'removeMeal'
          ? today
          : command.date;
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
        if (command.action === 'meal' || command.action === 'removeMeal') {
          // Coaches may always log food for the members they coach (studio rule); the meal
          // lands in the member's own nutrition journal, marked as logged by the coach.
          if (!member.userId)
            throw new ApiError(409, 'This member has no app account to keep a food journal.');
          const existing = await tx.nutritionEntry.findUnique({
            where: { id: command.id },
            select: { userId: true, loggedById: true, date: true },
          });
          // Only coach-logged entries of this member; their own entries stay theirs.
          if (existing && (existing.userId !== member.userId || !existing.loggedById))
            throw new ApiError(404, 'This entry is not available.');
          if (command.action === 'removeMeal') {
            if (existing) await tx.nutritionEntry.delete({ where: { id: command.id } });
          } else {
            if (
              (!existing || existing.date !== command.date) &&
              (await tx.nutritionEntry.count({
                where: { userId: member.userId, date: command.date },
              })) >= 100
            )
              throw new ApiError(409, 'Daily journal limit reached.');
            const entry = {
              date: command.date,
              meal: command.meal,
              description: command.description,
              calories: command.calories,
              protein: command.protein,
              carbs: command.carbs,
              fat: command.fat,
              waterMl: command.waterMl,
              loggedById: actor.id,
            };
            await tx.nutritionEntry.upsert({
              where: { id: command.id },
              create: { id: command.id, userId: member.userId, ...entry },
              update: entry,
            });
          }
          await tx.auditEvent.create({
            data: {
              actorId: actor.id,
              targetId: member.id,
              action: `studioFloor.${command.action}`,
            },
          });
          return { id: command.id };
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
          mode: command.mode,
          bodyweightKg: command.bodyweightKg,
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
        // A studio session is a studio visit: it lands on the attendance register too.
        // Online sessions are not visits.
        if (command.mode === 'studio')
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
