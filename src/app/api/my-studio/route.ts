import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { studioAccess } from '@/lib/studio-access';
import { studioCheckInCode } from '@/lib/studio-check-in';
import {
  activeStreak,
  calendarDays,
  floorExerciseSchema,
  floorTotals,
  parseMobilityScores,
  studioCheckInSchema,
  studioDay,
  type CalendarKind,
  type FloorExercise,
} from '@/lib/studio-floor';

const DAYS = 200;

function daysAgo(day: string, days: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

function parseExercises(value: unknown): FloorExercise[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    const parsed = floorExerciseSchema.safeParse(item);
    return parsed.success ? [parsed.data] : [];
  });
}

/**
 * The signed-in trainee's own studio life for the profile: studio visits, coach-logged floor
 * sessions, mobility screens, daily check-ins and workouts as one calendar, plus streaks.
 * Only the trainee's own rows; nothing about other members.
 */
async function get() {
  try {
    const actor = await requireUser();
    const today = studioDay(new Date());
    const since = daysAgo(today, DAYS);
    const sinceDate = new Date(`${since}T00:00:00+05:30`);
    const data = await db.$transaction(async (tx) => {
      const access = await studioAccess(actor.id, undefined, tx);
      const member =
        access?.trainee === true
          ? await tx.studioMember.findFirst({
              where: { studioId: access.studio.id, userId: actor.id },
              select: {
                id: true,
                joinedOn: true,
                primaryCoach: { select: { coachId: true } },
              },
            })
          : null;
      const [attendance, sessions, assessments, checkIns, sets, coach] = await Promise.all([
        member
          ? tx.studioAttendance.findMany({
              where: { memberId: member.id, date: { gte: since } },
              select: { date: true },
            })
          : [],
        member
          ? tx.studioSession.findMany({
              where: { memberId: member.id, date: { gte: since } },
              orderBy: [{ date: 'desc' }, { startedAt: 'desc' }],
              take: 60,
              select: {
                id: true,
                date: true,
                focus: true,
                exercises: true,
                energy: true,
                note: true,
                coachId: true,
              },
            })
          : [],
        member
          ? tx.mobilityAssessment.findMany({
              where: { memberId: member.id },
              orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
              take: 12,
              select: { id: true, assessedOn: true, scores: true, total: true, note: true },
            })
          : [],
        tx.checkIn.findMany({
          where: { userId: actor.id, createdAt: { gte: sinceDate } },
          select: { createdAt: true },
        }),
        tx.workoutSet.findMany({
          where: { userId: actor.id, createdAt: { gte: sinceDate } },
          select: { createdAt: true },
          take: 2000,
        }),
        member?.primaryCoach
          ? tx.user.findUnique({
              where: { id: member.primaryCoach.coachId },
              select: { name: true },
            })
          : null,
      ]);
      const coachIds = [...new Set(sessions.map((row) => row.coachId))];
      const coaches = coachIds.length
        ? await tx.user.findMany({
            where: { id: { in: coachIds } },
            select: { id: true, name: true },
          })
        : [];
      return { access, member, attendance, sessions, assessments, checkIns, sets, coach, coaches };
    });
    const events: { date: string; kind: CalendarKind }[] = [
      ...data.attendance.map((row) => ({ date: row.date, kind: 'visit' as const })),
      ...data.sessions.map((row) => ({ date: row.date, kind: 'session' as const })),
      ...data.assessments
        .filter((row) => row.assessedOn >= since)
        .map((row) => ({ date: row.assessedOn, kind: 'assessment' as const })),
      ...data.checkIns.map((row) => ({ date: studioDay(row.createdAt), kind: 'checkin' as const })),
      ...data.sets.map((row) => ({ date: studioDay(row.createdAt), kind: 'workout' as const })),
    ];
    const days = calendarDays(events);
    const monthPrefix = today.slice(0, 7);
    return NextResponse.json(
      {
        today,
        studio: data.access ? { id: data.access.studio.id, name: data.access.studio.name } : null,
        isMember: !!data.member,
        joinedOn: data.member?.joinedOn ?? null,
        coachName: data.coach?.name ?? null,
        checkedInToday: data.attendance.some((row) => row.date === today),
        days,
        streak: activeStreak(
          days.map((day) => day.date),
          today,
        ),
        visitsThisMonth: data.attendance.filter((row) => row.date.startsWith(monthPrefix)).length,
        totalVisits: data.attendance.length,
        sessions: data.sessions.map((row) => {
          const exercises = parseExercises(row.exercises);
          return {
            id: row.id,
            date: row.date,
            focus: row.focus,
            energy: row.energy,
            note: row.note,
            coachName: data.coaches.find((person) => person.id === row.coachId)?.name ?? 'Coach',
            exercises,
            totals: floorTotals(exercises),
          };
        }),
        assessments: data.assessments.map((row) => ({
          ...row,
          scores: parseMobilityScores(row.scores),
        })),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    return safeError(e);
  }
}

/** Front-desk check-in: the trainee types today's 4-digit studio code. */
async function post(request: Request) {
  try {
    const actor = await requireUser();
    const { code } = studioCheckInSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'studio-check-in', 8);
    const secret = process.env.BETTER_AUTH_SECRET;
    if (!secret) throw new ApiError(503, 'Studio check-in is not available right now.');
    const today = studioDay(new Date());
    const result = await db.$transaction(
      async (tx) => {
        const access = await studioAccess(actor.id, undefined, tx);
        if (!access?.trainee)
          throw new ApiError(403, 'Join a studio as a member to check in at the front desk.');
        const member = await tx.studioMember.findFirst({
          where: { studioId: access.studio.id, userId: actor.id, status: 'active' },
          select: { id: true },
        });
        if (!member) throw new ApiError(403, 'Ask the front desk to link your membership first.');
        if (code !== studioCheckInCode(secret, access.studio.id, today))
          throw new ApiError(400, 'That code does not match today’s code at the front desk.');
        const existing = await tx.studioAttendance.findUnique({
          where: { memberId_date: { memberId: member.id, date: today } },
          select: { id: true },
        });
        if (!existing) {
          await tx.studioAttendance.create({
            data: { studioId: access.studio.id, memberId: member.id, date: today },
          });
          await tx.auditEvent.create({
            data: { actorId: actor.id, targetId: member.id, action: 'studio.selfCheckIn' },
          });
        }
        return { alreadyCheckedIn: !!existing };
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json({ ok: true, date: today, ...result });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/my-studio', get);
export const POST = loggedRoute('/api/my-studio', post);
