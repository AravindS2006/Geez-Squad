import 'server-only';
/**
 * Authorized loading for session and weekly reports. Every read happens inside the caller's
 * transaction and is scoped by ids the actor is allowed to see:
 *
 * - Session report: the trainee themself, or a manager of that class (its host coach or a
 *   studio admin, `classPermissionsFromGrants`). Check-in data (bodyweight, energy) and the
 *   trainee's phone are only included for the trainee, an admin or their current primary
 *   coach, matching the workspace's check-in visibility. Previous-session comparison only
 *   uses classes the actor could manage (or any of the trainee's own, for the trainee).
 * - Weekly report: the trainee, or a coach who passes `requireTraineeAccess` (primary coach
 *   from the assignment date, or an admin), with the workspace's set visibility rules.
 */
import type { Prisma } from '@prisma/client';
import { ApiError } from './security';
import {
  classAccessGrants,
  classPermissionsFromGrants,
  requireTraineeAccess,
  studioAccess,
} from './studio-access';
import { measurementData } from './measurement-contract';
import { customDefinition } from './exercise-access';
import {
  buildSessionReport,
  buildWeeklyReport,
  type ReportCheckIn,
  type ReportLogbookSession,
  type ReportMeal,
  type ReportSet,
  type SessionReport,
  type WeeklyReport,
} from './session-report';
import { floorExerciseSchema } from './studio-floor';
import type { ExerciseDefinition } from './exercise-library';

type Tx = Prisma.TransactionClient;

const setInclude = {
  corrections: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 },
} satisfies Prisma.WorkoutSetInclude;
type SetRow = Prisma.WorkoutSetGetPayload<{ include: typeof setInclude }>;

export function toReportSet(row: SetRow): ReportSet {
  const m = measurementData(row.measurement);
  const latest = row.corrections[0];
  return {
    exercise: row.exercise,
    setNumber: row.setNumber,
    target: row.target,
    reps: row.reps,
    holdMs: row.holdMs,
    activeMs: row.activeMs,
    formScore: row.formScore,
    qualityScore: row.qualityScore,
    rangeDegrees: row.rangeDegrees,
    repSeconds: row.repSeconds,
    rejectedReps: row.rejectedReps,
    completed: row.completed,
    targetUnit: m.targetUnit,
    loadKg: row.loadKg,
    arms: m.arms ?? null,
    classId: row.classId,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt.toISOString(),
    correction: latest ? { reps: latest.reps, holdMs: latest.holdMs } : null,
  };
}

const toCheckIn = (row: {
  energy: number;
  soreness: number;
  sleepHours: number | null;
  bodyweightKg: number | null;
  createdAt: Date;
}): ReportCheckIn => ({
  energy: row.energy,
  soreness: row.soreness,
  sleepHours: row.sleepHours,
  bodyweightKg: row.bodyweightKg,
  createdAt: row.createdAt.toISOString(),
});

async function studioCustomExercises(tx: Tx, studioId: string): Promise<ExerciseDefinition[]> {
  const rows = await tx.customExercise.findMany({ where: { studioId }, take: 200 });
  return rows.map(customDefinition);
}

export type LoadedSessionReport = {
  report: SessionReport;
  studioName: string;
  traineeEmail: string;
  traineePhone: string | null;
  canManage: boolean;
  customExercises: ExerciseDefinition[];
};

export async function loadSessionReport(
  tx: Tx,
  actorId: string,
  classId: string,
  userId: string,
): Promise<LoadedSessionReport> {
  const item = await tx.classSession.findUnique({
    where: { id: classId },
    include: {
      studio: { select: { ownerId: true, status: true, name: true } },
      enrollments: { where: { userId }, select: { userId: true } },
    },
  });
  if (!item || !item.enrollments.length) throw new ApiError(404, 'This report is unavailable.');
  const self = actorId === userId;
  const grants = await classAccessGrants(item.studioId, actorId, tx);
  const canManage = classPermissionsFromGrants(item, actorId, grants).canManage;
  if (!self && !canManage) throw new ApiError(404, 'This report is unavailable.');
  const admin =
    item.studio.status !== 'closed' &&
    (item.studio.ownerId === actorId ||
      grants.some((g) => g.userId === actorId && g.role === 'admin' && g.status === 'active'));
  const [trainee, member, host] = await Promise.all([
    tx.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } }),
    tx.studioMember.findUnique({
      where: { studioId_userId: { studioId: item.studioId, userId } },
      include: { primaryCoach: true },
    }),
    tx.user.findUnique({
      where: { id: item.hostId ?? item.studio.ownerId },
      select: { name: true },
    }),
  ]);
  if (!trainee) throw new ApiError(404, 'This report is unavailable.');
  const primaryCoach =
    member?.primaryCoach?.coachId === actorId ? member.primaryCoach.assignedAt : null;
  const healthVisible = self || admin || primaryCoach !== null;
  const rows = await tx.workoutSet.findMany({
    where: { classId, userId },
    include: setInclude,
    orderBy: { startedAt: 'asc' },
    take: 300,
  });
  const before = item.startedAt ?? item.startsAt;
  const previousClass = await tx.classSession.findFirst({
    where: {
      id: { not: classId },
      studioId: item.studioId,
      status: 'completed',
      startsAt: { lt: before },
      enrollments: { some: { userId } },
      workoutSets: { some: { userId } },
      ...(self || admin ? {} : { hostId: actorId }),
    },
    orderBy: { startsAt: 'desc' },
    select: { id: true },
  });
  const previousRows = previousClass
    ? await tx.workoutSet.findMany({
        where: { classId: previousClass.id, userId },
        include: setInclude,
        take: 300,
      })
    : [];
  const checkIn = healthVisible
    ? await tx.checkIn.findFirst({
        where: {
          userId,
          createdAt: {
            lte: item.endedAt ?? new Date(),
            ...(primaryCoach && !admin && !self ? { gte: primaryCoach } : {}),
          },
        },
        orderBy: { createdAt: 'desc' },
      })
    : null;
  const customExercises = await studioCustomExercises(tx, item.studioId);
  const report = buildSessionReport({
    title: item.title,
    coachName: host?.name ?? 'your coach',
    trainee: { id: trainee.id, name: trainee.name },
    startedAt: item.startedAt?.toISOString() ?? null,
    endedAt: item.endedAt?.toISOString() ?? null,
    sets: rows.map(toReportSet),
    previousSets: previousRows.map(toReportSet),
    checkIn: checkIn ? toCheckIn(checkIn) : null,
    customExercises,
  });
  return {
    report,
    studioName: item.studio.name,
    traineeEmail: trainee.email,
    traineePhone: healthVisible && !self ? member?.phone || null : null,
    canManage,
    customExercises,
  };
}

export type LoadedWeeklyReport = {
  report: WeeklyReport;
  studioName: string;
  traineeEmail: string;
  customExercises: ExerciseDefinition[];
};

export async function loadWeeklyReport(
  tx: Tx,
  actorId: string,
  userId: string,
  studio: { id: string; name: string } | null,
  now = new Date(),
): Promise<LoadedWeeklyReport> {
  const self = actorId === userId;
  let since: Date | null = null;
  if (!self) {
    // Someone else's report reads as missing (404), whatever the actor's role.
    if (!studio || !(await studioAccess(actorId, studio.id, tx))?.coach)
      throw new ApiError(404, 'This trainee is not assigned to you.');
    const access = await requireTraineeAccess(actorId, studio.id, userId, tx);
    since = access.since;
  }
  const trainee = await tx.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true },
  });
  if (!trainee) throw new ApiError(404, 'This report is unavailable.');
  const from = new Date(now.getTime() - 15 * 86400000);
  const rows = await tx.workoutSet.findMany({
    where: {
      userId,
      startedAt: { gte: since && since > from ? since : from },
      ...(self || !studio ? {} : { OR: [{ classId: null }, { class: { studioId: studio.id } }] }),
    },
    include: setInclude,
    orderBy: { startedAt: 'desc' },
    take: 1000,
  });
  const checkIns = await tx.checkIn.findMany({
    where: { userId, createdAt: { gte: since && since > from ? since : from } },
    orderBy: { createdAt: 'desc' },
    take: 30,
  });
  const customExercises = studio ? await studioCustomExercises(tx, studio.id) : [];
  const { logbook, meals, nutritionTarget } = await weeklyLogbook(tx, {
    self,
    userId,
    studioId: studio?.id ?? null,
    since: since && since > from ? since : from,
    now,
  });
  return {
    report: buildWeeklyReport({
      trainee: { id: trainee.id, name: trainee.name },
      sets: rows.map(toReportSet),
      checkIns: checkIns.map(toCheckIn),
      now,
      timeZone: 'Asia/Kolkata',
      customExercises,
      logbook,
      meals,
      nutritionTarget,
    }),
    studioName: studio?.name ?? 'Geez Squad',
    traineeEmail: trainee.email,
    customExercises,
  };
}

const studioDayOf = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * Coach logbook sessions and food entries for the weekly report. The trainee sees their own
 * (every studio); a coach or admin sees this studio's sessions from the assignment date and,
 * from the food journal, the meals coaches logged plus the trainee's own entries only when
 * the trainee shares their journal (nutrition stays private by default).
 */
async function weeklyLogbook(
  tx: Tx,
  {
    self,
    userId,
    studioId,
    since,
    now,
  }: { self: boolean; userId: string; studioId: string | null; since: Date; now: Date },
): Promise<{
  logbook: ReportLogbookSession[];
  meals: ReportMeal[];
  nutritionTarget: { calories: number | null; protein: number | null } | null;
}> {
  const members = await tx.studioMember.findMany({
    where: { userId, ...(self || !studioId ? {} : { studioId }) },
    select: { id: true },
  });
  const fromDay = studioDayOf(since);
  const today = studioDayOf(now);
  const [sessions, profile] = await Promise.all([
    members.length
      ? tx.studioSession.findMany({
          where: { memberId: { in: members.map((m) => m.id) }, date: { gte: fromDay, lte: today } },
          orderBy: [{ date: 'desc' }, { startedAt: 'desc' }],
          take: 60,
          select: {
            date: true,
            mode: true,
            startedAt: true,
            endedAt: true,
            bodyweightKg: true,
            exercises: true,
          },
        })
      : [],
    tx.nutritionProfile.findUnique({
      where: { userId },
      select: { shareWithCoach: true, calories: true, protein: true },
    }),
  ]);
  const readable = self || !!profile?.shareWithCoach;
  const weekFrom = studioDayOf(new Date(Math.max(since.getTime(), now.getTime() - 7 * 86400000)));
  const entries = await tx.nutritionEntry.findMany({
    where: {
      userId,
      date: { gte: weekFrom, lte: today },
      ...(readable ? {} : { loggedById: { not: null } }),
    },
    select: { date: true, meal: true, calories: true, protein: true, loggedById: true },
    take: 700,
  });
  return {
    logbook: sessions.map((row) => ({
      date: row.date,
      mode: row.mode,
      bodyweightKg: row.bodyweightKg,
      minutes: row.endedAt
        ? Math.max(0, Math.round((row.endedAt.getTime() - row.startedAt.getTime()) / 60000))
        : null,
      exercises: Array.isArray(row.exercises)
        ? row.exercises.flatMap((item) => {
            const parsed = floorExerciseSchema.safeParse(item);
            return parsed.success ? [parsed.data] : [];
          })
        : [],
    })),
    meals: entries.map((row) => ({
      date: row.date,
      meal: row.meal,
      calories: row.calories,
      protein: row.protein,
      byCoach: !!row.loggedById,
    })),
    nutritionTarget: readable
      ? { calories: profile?.calories ?? null, protein: profile?.protein ?? null }
      : null,
  };
}
