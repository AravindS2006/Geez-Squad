import 'server-only';
import type { Prisma } from '@prisma/client';
import { customDefinition } from './exercise-access';
import { parseJournal } from './daily-check-in';
import { historyInclude, workoutView } from './workout-history';
import { coachTraineeWhere, requireTraineeAccess } from './studio-access';
import { studioToday } from './studio-operations';
import {
  buildClientReview,
  buildCoachReview,
  type ClientReview,
  type CoachReviewSummary,
  type ReviewClientInput,
  type ReviewWindowDays,
} from './coach-review';
import type { ExerciseDefinition } from './exercise-library';
import type { CheckInView, WorkoutSetView } from './types';

type Tx = Prisma.TransactionClient;

const MAX_REVIEW_MEMBERS = 150;
const MAX_REVIEW_SETS = 2000;
const MAX_REVIEW_CHECKINS = 600;
const MAX_REVIEW_SESSIONS = 600;

async function loadStudioCustomExercises(tx: Tx, studioId: string): Promise<ExerciseDefinition[]> {
  const rows = await tx.customExercise.findMany({ where: { studioId }, take: 200 });
  return rows.map(customDefinition);
}

function toCheckInView(row: {
  id: string;
  userId: string;
  user: { name: string };
  energy: number;
  soreness: number;
  effort: number | null;
  sleepHours: number | null;
  bodyweightKg: number | null;
  note: string;
  journal: unknown;
  createdAt: Date;
}): CheckInView {
  return {
    id: row.id,
    userId: row.userId,
    userName: row.user.name,
    energy: row.energy,
    soreness: row.soreness,
    effort: row.effort,
    sleepHours: row.sleepHours,
    bodyweightKg: row.bodyweightKg,
    note: row.note,
    journal: parseJournal(row.journal),
    createdAt: row.createdAt.toISOString(),
  };
}

function earliestDate(dates: Date[]): Date {
  return dates.reduce((min, item) => (item < min ? item : min), dates[0]);
}

/**
 * Loads authorized cohort or single-trainee review data strictly inside the caller's transaction.
 * Respects studio scope, active role grants, and primary coach assignment dates.
 * Nutrition journals are intentionally never queried here (private by default).
 */
export async function loadCoachReview(
  tx: Tx,
  options: {
    actorId: string;
    studioId: string;
    admin: boolean;
    windowDays: ReviewWindowDays;
    userId?: string;
    now?: Date;
  },
): Promise<{ review: CoachReviewSummary; forbiddenTokens: string[] }> {
  const { actorId, studioId, admin, windowDays, userId, now = new Date() } = options;

  let members: {
    id: string;
    userId: string | null;
    name: string;
    joinedOn: string;
    createdAt: Date;
    primaryCoach: { coachId: string; assignedAt: Date } | null;
  }[];

  if (userId) {
    // Unassigned or cross-studio trainees return 404.
    const verified = await requireTraineeAccess(actorId, studioId, userId, tx);
    members = [verified.member];
  } else {
    members = await tx.studioMember.findMany({
      where: {
        ...coachTraineeWhere(studioId, actorId, admin),
        status: 'active',
      },
      include: { primaryCoach: true },
      orderBy: { name: 'asc' },
      take: MAX_REVIEW_MEMBERS,
    });
  }

  const linked = members.filter((m): m is typeof m & { userId: string } => Boolean(m.userId));
  if (!linked.length) {
    return {
      review: buildCoachReview([], { windowDays, now, studioWide: admin }),
      forbiddenTokens: [],
    };
  }

  const userIds = linked.map((m) => m.userId);
  const memberIds = linked.map((m) => m.id);
  const lookbackStart = new Date(now.getTime() - (windowDays * 2 + 2) * 86_400_000);
  const lookbackDay = studioToday(lookbackStart);
  const todayDay = studioToday(now);

  const assignmentStarts = new Map<string, Date | null>();
  for (const member of linked) {
    assignmentStarts.set(member.userId, admin ? null : (member.primaryCoach?.assignedAt ?? now));
  }

  const setWhere: Prisma.WorkoutSetWhereInput = {
    OR: linked.map((m) => {
      const since = assignmentStarts.get(m.userId);
      const startedAt = since ? earliestDate([since, now]) : lookbackStart;
      return {
        userId: m.userId,
        startedAt: { gte: since && since > lookbackStart ? startedAt : lookbackStart },
        OR: [{ classId: null }, { class: { studioId } }],
      };
    }),
  };

  const checkInWhere: Prisma.CheckInWhereInput = {
    OR: linked.map((m) => {
      const since = assignmentStarts.get(m.userId);
      return {
        userId: m.userId,
        createdAt: { gte: since && since > lookbackStart ? since : lookbackStart },
      };
    }),
  };

  const [setRows, checkInRows, assignmentRows, sessionRows, customExercises, studio] =
    await Promise.all([
      tx.workoutSet.findMany({
        where: setWhere,
        include: historyInclude,
        orderBy: { endedAt: 'desc' },
        take: MAX_REVIEW_SETS,
      }),
      tx.checkIn.findMany({
        where: checkInWhere,
        include: { user: { select: { name: true } } },
        orderBy: { createdAt: 'desc' },
        take: MAX_REVIEW_CHECKINS,
      }),
      tx.planAssignment.findMany({
        where: { studioId, userId: { in: userIds } },
        include: { plan: { select: { name: true } } },
      }),
      tx.studioSession.findMany({
        where: {
          memberId: { in: memberIds },
          date: { gte: lookbackDay, lte: todayDay },
        },
        select: { memberId: true, date: true },
        take: MAX_REVIEW_SESSIONS,
      }),
      loadStudioCustomExercises(tx, studioId),
      tx.studio.findUnique({ where: { id: studioId }, select: { name: true } }),
    ]);

  const setsByUser = new Map<string, WorkoutSetView[]>();
  for (const row of setRows) {
    const view = workoutView(row);
    const list = setsByUser.get(row.userId) ?? [];
    list.push(view);
    setsByUser.set(row.userId, list);
  }

  const checkInsByUser = new Map<string, CheckInView[]>();
  for (const row of checkInRows) {
    const list = checkInsByUser.get(row.userId) ?? [];
    list.push(toCheckInView(row));
    checkInsByUser.set(row.userId, list);
  }

  const assignmentByUser = new Map<string, { planName: string }>();
  for (const row of assignmentRows) {
    assignmentByUser.set(row.userId, { planName: row.plan.name });
  }

  const sessionsByMember = new Map<string, { date: string }[]>();
  for (const row of sessionRows) {
    const list = sessionsByMember.get(row.memberId) ?? [];
    list.push({ date: row.date });
    sessionsByMember.set(row.memberId, list);
  }

  const inputs: ReviewClientInput[] = linked.map((member) => {
    const since = assignmentStarts.get(member.userId);
    const plan = assignmentByUser.get(member.userId) ?? null;
    return {
      userId: member.userId,
      name: member.name,
      assignedAt: since ? since.toISOString() : null,
      joinedAt: member.createdAt.toISOString(),
      hasAssignedPlan: Boolean(plan),
      assignedPlanName: plan?.planName ?? null,
      sets: setsByUser.get(member.userId) ?? [],
      checkIns: checkInsByUser.get(member.userId) ?? [],
      loggedSessions: sessionsByMember.get(member.id) ?? [],
    };
  });

  const review = buildCoachReview(inputs, {
    windowDays,
    now,
    studioWide: admin,
    customExercises,
  });

  const forbiddenTokens = [
    studioId,
    studio?.name ?? '',
    ...linked.flatMap((m) => [m.userId, m.name, ...m.name.split(/\s+/)]),
  ].filter((token) => token.trim().length >= 3);

  return { review, forbiddenTokens };
}

/**
 * Loads one strictly scoped client review for drafting (404 if unassigned or cross-studio).
 */
export async function loadSingleClientReview(
  tx: Tx,
  options: {
    actorId: string;
    studioId: string;
    admin: boolean;
    userId: string;
    windowDays: ReviewWindowDays;
    now?: Date;
  },
): Promise<{ client: ClientReview; forbiddenTokens: string[] }> {
  const { review, forbiddenTokens } = await loadCoachReview(tx, options);
  const client = review.trainees[0];
  if (!client) {
    // Re-run via buildClientReview shouldn't happen since requireTraineeAccess verified membership.
    return {
      client: buildClientReview(
        {
          userId: options.userId,
          name: 'Member',
          assignedAt: null,
          joinedAt: (options.now ?? new Date()).toISOString(),
          hasAssignedPlan: false,
          assignedPlanName: null,
          sets: [],
          checkIns: [],
        },
        { windowDays: options.windowDays, now: options.now },
      ),
      forbiddenTokens,
    };
  }
  return { client, forbiddenTokens };
}
