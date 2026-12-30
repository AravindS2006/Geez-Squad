import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { db, isSqliteDatabase } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { coachTraineeWhere, requireStudio } from '@/lib/studio-access';
import { studioDayRange } from '@/lib/check-in-register';
import { parseJournal } from '@/lib/daily-check-in';
import { writeMetrics } from '@/lib/metrics-write';
import { parseMobilityScores } from '@/lib/studio-floor';
import { addDays, studioToday } from '@/lib/studio-operations';
import {
  TASK_HISTORY_DAYS,
  TASK_HISTORY_WINDOW,
  TASK_MAX_OPEN_PER_COACH,
  buildDailyHistory,
  buildTaskSuggestions,
  coachTaskCommandSchema,
  compareCompletedTasks,
  compareOpenTasks,
  isTaskInAssignmentWindow,
  isValidIsoDate,
  normalizePriority,
  taskHistoryDate,
  validateTaskDueOn,
  type CoachTaskClient,
  type CoachTaskView,
  type CoachTasksResponse,
} from '@/lib/coach-tasks';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

type ScopedClient = {
  id: string;
  memberId: string;
  name: string;
  assignedAt: Date;
  assignedOn: string;
};

const TASK_RECORD_SELECT = {
  id: true,
  memberId: true,
  coachId: true,
  kind: true,
  title: true,
  priority: true,
  dueOn: true,
  completedAt: true,
  createdAt: true,
  member: { select: { studioId: true, userId: true } },
} satisfies Prisma.CoachRecordSelect;

type TaskRecordRow = Prisma.CoachRecordGetPayload<{ select: typeof TASK_RECORD_SELECT }>;

function toClientView(client: ScopedClient): CoachTaskClient {
  return {
    id: client.id,
    name: client.name,
    assignedAt: client.assignedAt.toISOString(),
    assignedOn: client.assignedOn,
  };
}

function toTaskView(row: TaskRecordRow, dueOn: string, client: ScopedClient): CoachTaskView {
  return {
    id: row.id,
    userId: client.id,
    userName: client.name,
    title: row.title,
    dueOn,
    priority: normalizePriority(row.priority),
    completedAt: row.completedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function isValidTaskRecord(
  row: TaskRecordRow,
  studioId: string,
  coachId: string,
  client: ScopedClient,
): row is TaskRecordRow & { dueOn: string } {
  return (
    row.kind === 'task' &&
    typeof row.dueOn === 'string' &&
    isValidIsoDate(row.dueOn) &&
    row.memberId === client.memberId &&
    row.member.studioId === studioId &&
    row.member.userId === client.id &&
    isTaskInAssignmentWindow(
      {
        studioId: row.member.studioId,
        coachId: row.coachId,
        userId: row.member.userId,
        dueOn: row.dueOn,
        createdAt: row.createdAt,
      },
      {
        studioId,
        coachId,
        userId: client.id,
        assignedAt: client.assignedAt,
      },
    )
  );
}

async function assignedClients(
  tx: Prisma.TransactionClient,
  studioId: string,
  coachId: string,
): Promise<ScopedClient[]> {
  const members = await tx.studioMember.findMany({
    where: {
      // Strictly active current primary assignments for this coach (admins included).
      ...coachTraineeWhere(studioId, coachId, false),
      status: 'active',
    },
    include: { primaryCoach: true },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  });
  return members
    .filter(
      (m): m is typeof m & { userId: string; primaryCoach: NonNullable<typeof m.primaryCoach> } =>
        Boolean(m.userId && m.primaryCoach),
    )
    .map((m) => ({
      id: m.userId,
      memberId: m.id,
      name: m.name,
      assignedAt: m.primaryCoach.assignedAt,
      assignedOn: studioToday(m.primaryCoach.assignedAt),
    }));
}

async function requireAssignedClient(
  tx: Prisma.TransactionClient,
  studioId: string,
  coachId: string,
  userId: string,
  notFoundMessage: string,
): Promise<ScopedClient> {
  const member = await tx.studioMember.findFirst({
    where: {
      ...coachTraineeWhere(studioId, coachId, false),
      userId,
      status: 'active',
    },
    include: { primaryCoach: true },
  });
  if (!member?.userId || !member.primaryCoach) {
    throw new ApiError(404, notFoundMessage);
  }
  return {
    id: member.userId,
    memberId: member.id,
    name: member.name,
    assignedAt: member.primaryCoach.assignedAt,
    assignedOn: studioToday(member.primaryCoach.assignedAt),
  };
}

function optionalStudioId(value: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > 100) throw new ApiError(400, 'Choose a valid studio.');
  return trimmed;
}

/**
 * Coach follow-up tasks, daily history and real-record suggestions, strictly scoped to the
 * actor's active current primary trainee assignments and dated since each assignment began.
 */
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const params = new URL(request.url).searchParams;
    const now = new Date();
    const today = studioToday(now);
    const date = taskHistoryDate(params.get('date'), now);
    if (!date) throw new ApiError(400, `Choose a date within the last ${TASK_HISTORY_DAYS} days.`);
    const requestedStudioId = optionalStudioId(params.get('studioId'));

    const payload = await db.$transaction(async (tx): Promise<CoachTasksResponse> => {
      const access = await requireStudio(actor.id, 'coach', requestedStudioId, tx);
      const studioId = access.studio.id;
      const records = tx.coachRecord;
      if (!records)
        throw new ApiError(503, 'Coach tasks storage is not ready yet.', 'COACH_TASKS_UNAVAILABLE');
      const clients = await assignedClients(tx, studioId, actor.id);
      if (!clients.length) {
        return {
          today,
          date,
          studioId,
          clients: [],
          openTasks: [],
          completedTasks: [],
          history: buildDailyHistory([], [], date, TASK_HISTORY_WINDOW),
          suggestions: [],
        };
      }

      const byMemberId = new Map(clients.map((c) => [c.memberId, c]));
      const assignmentFilter = clients.map((c) => ({
        memberId: c.memberId,
        createdAt: { gte: c.assignedAt },
        dueOn: { gte: c.assignedOn },
      }));
      const windowStart = studioDayRange(addDays(date, -(TASK_HISTORY_WINDOW - 1))).start;
      const windowEnd = studioDayRange(date).end;
      const todayRange = studioDayRange(today);

      const [
        openRows,
        completedRows,
        completedTodayRows,
        checkIns,
        planAssignments,
        workoutSets,
        floorSessions,
        mobilityRows,
      ] = await Promise.all([
        records.findMany({
          where: {
            coachId: actor.id,
            kind: 'task',
            completedAt: null,
            member: { studioId },
            OR: assignmentFilter,
          },
          select: TASK_RECORD_SELECT,
          orderBy: [{ dueOn: 'asc' }, { createdAt: 'asc' }],
          take: 200,
        }),
        records.findMany({
          where: {
            coachId: actor.id,
            kind: 'task',
            completedAt: { gte: windowStart, lt: windowEnd },
            member: { studioId },
            OR: assignmentFilter,
          },
          select: TASK_RECORD_SELECT,
          orderBy: [{ completedAt: 'desc' }],
          take: 300,
        }),
        date === today
          ? Promise.resolve<TaskRecordRow[]>([])
          : records.findMany({
              where: {
                coachId: actor.id,
                kind: 'task',
                completedAt: { gte: todayRange.start, lt: todayRange.end },
                member: { studioId },
                OR: assignmentFilter,
              },
              select: TASK_RECORD_SELECT,
              orderBy: [{ completedAt: 'desc' }],
              take: 100,
            }),
        tx.checkIn.findMany({
          where: {
            OR: clients.map((c) => ({ userId: c.id, createdAt: { gte: c.assignedAt, lte: now } })),
          },
          orderBy: { createdAt: 'desc' },
          distinct: ['userId'],
          take: clients.length,
        }),
        tx.planAssignment.findMany({
          where: { studioId, userId: { in: clients.map((c) => c.id) } },
          select: { userId: true },
        }),
        tx.workoutSet.findMany({
          where: {
            OR: clients.map((c) => ({
              userId: c.id,
              startedAt: { gte: c.assignedAt, lte: now },
              AND: [
                { OR: [{ reps: { gt: 0 } }, { holdMs: { gt: 0 } }] },
                { OR: [{ classId: null }, { class: { studioId } }] },
              ],
            })),
          },
          orderBy: { endedAt: 'desc' },
          distinct: ['userId'],
          select: { userId: true, endedAt: true },
          take: clients.length,
        }),
        tx.studioSession.findMany({
          where: {
            studioId,
            OR: clients.map((c) => ({
              memberId: c.memberId,
              startedAt: { gte: c.assignedAt, lte: now },
              date: { gte: c.assignedOn, lte: today },
            })),
          },
          orderBy: [{ date: 'desc' }, { startedAt: 'desc' }],
          distinct: ['memberId'],
          select: { memberId: true, startedAt: true },
          take: clients.length,
        }),
        tx.mobilityAssessment.findMany({
          where: {
            studioId,
            OR: clients.map((c) => ({
              memberId: c.memberId,
              createdAt: { gte: c.assignedAt, lte: now },
              assessedOn: { gte: c.assignedOn, lte: today },
            })),
          },
          orderBy: [{ assessedOn: 'desc' }, { createdAt: 'desc' }],
          distinct: ['memberId'],
          select: { id: true, memberId: true, assessedOn: true, scores: true },
          take: clients.length,
        }),
      ]);

      const projectValidTask = (row: TaskRecordRow): CoachTaskView | null => {
        const client = byMemberId.get(row.memberId);
        if (!client || !isValidTaskRecord(row, studioId, actor.id, client)) return null;
        return toTaskView(row, row.dueOn, client);
      };

      const openTasks = openRows
        .map(projectValidTask)
        .filter((task): task is CoachTaskView => !!task)
        .sort(compareOpenTasks);
      const completedTasks = completedRows
        .map(projectValidTask)
        .filter((task): task is CoachTaskView => !!task)
        .sort(compareCompletedTasks);
      const completedToday = (date === today ? completedRows : completedTodayRows)
        .map(projectValidTask)
        .filter((task): task is CoachTaskView => !!task);

      const checkInByUser = new Map(checkIns.map((row) => [row.userId, row]));
      const planUsers = new Set(planAssignments.map((row) => row.userId));
      const setByUser = new Map(workoutSets.map((row) => [row.userId, row.endedAt.toISOString()]));
      const floorByUser = new Map(
        floorSessions
          .map((row) => {
            const client = byMemberId.get(row.memberId);
            return client ? ([client.id, row.startedAt.toISOString()] as const) : null;
          })
          .filter((entry): entry is readonly [string, string] => !!entry),
      );
      const mobilityByUser = new Map(
        mobilityRows
          .map((row) => {
            const client = byMemberId.get(row.memberId);
            return client
              ? ([
                  client.id,
                  {
                    id: row.id,
                    assessedOn: row.assessedOn,
                    scores: parseMobilityScores(row.scores),
                  },
                ] as const)
              : null;
          })
          .filter((entry): entry is NonNullable<typeof entry> => !!entry),
      );

      const suggestions = buildTaskSuggestions(
        clients.map((client) => {
          const checkIn = checkInByUser.get(client.id);
          return {
            userId: client.id,
            name: client.name,
            assignedAt: client.assignedAt.toISOString(),
            assignedOn: client.assignedOn,
            hasPlan: planUsers.has(client.id),
            latestCheckIn: checkIn
              ? {
                  ...checkIn,
                  userName: client.name,
                  journal: parseJournal(checkIn.journal),
                  createdAt: checkIn.createdAt.toISOString(),
                }
              : null,
            lastWorkoutSetAt: setByUser.get(client.id) ?? null,
            lastFloorSessionAt: floorByUser.get(client.id) ?? null,
            latestMobility: mobilityByUser.get(client.id) ?? null,
          };
        }),
        [...openTasks, ...completedToday],
        now,
      );

      return {
        today,
        date,
        studioId,
        clients: clients.map(toClientView),
        openTasks,
        completedTasks,
        history: buildDailyHistory(openTasks, completedTasks, date, TASK_HISTORY_WINDOW),
        suggestions,
      };
    });

    return NextResponse.json(payload, { headers: NO_STORE });
  } catch (e) {
    return safeError(e);
  }
}

async function post(request: Request) {
  try {
    const actor = await requireUser();
    const command = coachTaskCommandSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'coach-tasks', 60);
    const today = studioToday();

    const result = await writeMetrics(
      () =>
        db.$transaction(
          async (tx) => {
            const access = await requireStudio(actor.id, 'coach', command.studioId, tx);
            const studioId = access.studio.id;
            const records = tx.coachRecord;
            if (!records)
              throw new ApiError(
                503,
                'Coach tasks storage is not ready yet.',
                'COACH_TASKS_UNAVAILABLE',
              );

            if (command.action === 'create') {
              const client = await requireAssignedClient(
                tx,
                studioId,
                actor.id,
                command.userId,
                'This trainee is not currently assigned to you.',
              );
              const dueError = validateTaskDueOn(command.dueOn, client.assignedOn, today);
              if (dueError) throw new ApiError(400, dueError);

              if (command.id) {
                const existing = await records.findUnique({
                  where: { id: command.id },
                  select: TASK_RECORD_SELECT,
                });
                if (existing) {
                  if (!isValidTaskRecord(existing, studioId, actor.id, client)) {
                    throw new ApiError(404, 'This task is unavailable.');
                  }
                  return {
                    ok: true as const,
                    duplicate: true,
                    task: toTaskView(existing, existing.dueOn, client),
                  };
                }
              }

              const openCount = await records.count({
                where: {
                  coachId: actor.id,
                  kind: 'task',
                  completedAt: null,
                  member: { studioId },
                },
              });
              if (openCount >= TASK_MAX_OPEN_PER_COACH) {
                throw new ApiError(
                  409,
                  'Open task limit reached. Complete existing tasks before adding more.',
                );
              }

              const created = await records.create({
                data: {
                  ...(command.id ? { id: command.id } : {}),
                  memberId: client.memberId,
                  coachId: actor.id,
                  kind: 'task',
                  title: command.title,
                  notes: '',
                  dueOn: command.dueOn,
                  priority: command.priority,
                  completedAt: null,
                },
                select: TASK_RECORD_SELECT,
              });
              await tx.auditEvent.create({
                data: {
                  actorId: actor.id,
                  targetId: client.id,
                  action: 'coachTask.create',
                  detailsJson: {
                    taskId: created.id,
                    studioId,
                    dueOn: created.dueOn,
                    priority: created.priority,
                  },
                },
              });
              return { ok: true as const, task: toTaskView(created, command.dueOn, client) };
            }

            const existing = await records.findFirst({
              where: { id: command.id, coachId: actor.id, kind: 'task', member: { studioId } },
              select: TASK_RECORD_SELECT,
            });
            if (!existing || !existing.member.userId)
              throw new ApiError(404, 'This task is unavailable.');
            const client = await requireAssignedClient(
              tx,
              studioId,
              actor.id,
              existing.member.userId,
              'This task is unavailable.',
            );
            if (!isValidTaskRecord(existing, studioId, actor.id, client)) {
              throw new ApiError(404, 'This task is unavailable.');
            }

            if (command.action === 'update') {
              if (command.dueOn !== undefined) {
                const dueError = validateTaskDueOn(command.dueOn, client.assignedOn, today);
                if (dueError) throw new ApiError(400, dueError);
              }
              const updated = await records.update({
                where: { id: existing.id },
                data: {
                  ...(command.title !== undefined ? { title: command.title } : {}),
                  ...(command.dueOn !== undefined ? { dueOn: command.dueOn } : {}),
                  ...(command.priority !== undefined ? { priority: command.priority } : {}),
                },
                select: TASK_RECORD_SELECT,
              });
              await tx.auditEvent.create({
                data: {
                  actorId: actor.id,
                  targetId: client.id,
                  action: 'coachTask.update',
                  detailsJson: {
                    taskId: updated.id,
                    studioId,
                    dueOn: updated.dueOn,
                    priority: updated.priority,
                  },
                },
              });
              return {
                ok: true as const,
                task: toTaskView(updated, command.dueOn ?? existing.dueOn, client),
              };
            }

            if (command.action === 'complete') {
              if (existing.completedAt) {
                return { ok: true as const, task: toTaskView(existing, existing.dueOn, client) };
              }
              const completed = await records.update({
                where: { id: existing.id },
                data: { completedAt: new Date() },
                select: TASK_RECORD_SELECT,
              });
              await tx.auditEvent.create({
                data: {
                  actorId: actor.id,
                  targetId: client.id,
                  action: 'coachTask.complete',
                  detailsJson: { taskId: completed.id, studioId },
                },
              });
              return { ok: true as const, task: toTaskView(completed, existing.dueOn, client) };
            }

            if (!existing.completedAt) {
              return { ok: true as const, task: toTaskView(existing, existing.dueOn, client) };
            }
            const reopened = await records.update({
              where: { id: existing.id },
              data: { completedAt: null },
              select: TASK_RECORD_SELECT,
            });
            await tx.auditEvent.create({
              data: {
                actorId: actor.id,
                targetId: client.id,
                action: 'coachTask.reopen',
                detailsJson: { taskId: reopened.id, studioId },
              },
            });
            return { ok: true as const, task: toTaskView(reopened, existing.dueOn, client) };
          },
          { isolationLevel: 'Serializable' },
        ),
      isSqliteDatabase(),
    );

    return NextResponse.json(result, { headers: NO_STORE });
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002') {
      return safeError(new ApiError(409, 'This task was already created.'));
    }
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/coach-tasks', get);
export const POST = loggedRoute('/api/coach-tasks', post);
