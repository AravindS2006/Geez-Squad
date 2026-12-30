import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { coachTraineeWhere, studioAccess } from '@/lib/studio-access';
import { studioToday } from '@/lib/studio-operations';
import { recordCommand, studioRange, type CoachDay } from '@/lib/coach-day';
import { isTaskInAssignmentWindow, isValidIsoDate } from '@/lib/coach-tasks';
import { mealWeekSchema } from '@/lib/nutrition';
import type { Prisma } from '@prisma/client';

function taskAssignmentWindowStart(
  primaryCoach: { coachId: string; assignedAt: Date } | null,
  coachId: string,
  admin: boolean,
): Date | null | undefined {
  if (primaryCoach?.coachId === coachId) return primaryCoach.assignedAt;
  return admin ? undefined : null;
}

function isCoachDayTaskVisible(
  record: {
    kind: string;
    coachId: string;
    dueOn: string | null;
    createdAt: Date;
    studioId: string;
    userId: string | null;
    primaryCoach: { coachId: string; assignedAt: Date } | null;
  },
  studioId: string,
  coachId: string,
  admin: boolean,
): boolean {
  if (record.kind !== 'task') return true;
  const assignedAt = taskAssignmentWindowStart(record.primaryCoach, coachId, admin);
  if (assignedAt === undefined) return true;
  return Boolean(
    assignedAt &&
    record.userId &&
    record.dueOn &&
    isValidIsoDate(record.dueOn) &&
    isTaskInAssignmentWindow(
      {
        studioId: record.studioId,
        coachId: record.coachId,
        userId: record.userId,
        dueOn: record.dueOn,
        createdAt: record.createdAt,
      },
      { studioId, coachId, userId: record.userId, assignedAt },
    ),
  );
}

async function scope(tx: Prisma.TransactionClient, actor: string) {
  const access = await studioAccess(actor, undefined, tx);
  if (!access?.coach) throw new ApiError(403, 'Coach access required.');
  const { studio, admin } = access;
  return {
    studio,
    admin,
    where: { ...coachTraineeWhere(studio.id, actor, admin), status: 'active' },
  };
}
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const params = new URL(request.url).searchParams;
    const today = studioToday();
    const date = z.iso.date().parse(params.get('date') ?? today);
    const days = z.coerce
      .number()
      .int()
      .min(1)
      .max(31)
      .parse(params.get('days') ?? 1);
    const data = await db.$transaction(
      async (tx) => {
        const { studio, admin, where } = await scope(tx, actor.id);
        const members = await tx.studioMember.findMany({
          where,
          select: {
            id: true,
            userId: true,
            name: true,
            goal: true,
            primaryCoach: { select: { coachId: true, assignedAt: true } },
          },
          orderBy: { name: 'asc' },
        });
        const ids = members.map((m) => m.userId!);
        const recordFilters: Prisma.CoachRecordWhereInput[] = members.map((m) => {
          const assignedAt = taskAssignmentWindowStart(m.primaryCoach, actor.id, admin);
          if (assignedAt === undefined) return { memberId: m.id };
          if (!assignedAt) return { memberId: m.id, kind: { not: 'task' } };
          return {
            memberId: m.id,
            OR: [
              { kind: { not: 'task' } },
              {
                kind: 'task',
                createdAt: { gte: assignedAt },
                dueOn: { gte: studioToday(assignedAt) },
              },
            ],
          };
        });
        const [plans, shared, sessions, records] = await Promise.all([
          tx.planAssignment.findMany({
            where: { studioId: studio.id, userId: { in: ids } },
            select: { userId: true, plan: { select: { name: true } } },
          }),
          tx.nutritionProfile.findMany({
            where: { userId: { in: ids }, shareWithCoach: true },
            select: { userId: true, weeklyMeals: true },
          }),
          tx.classSession.findMany({
            where: {
              studioId: studio.id,
              OR: [
                { hostId: actor.id },
                ...(studio.ownerId === actor.id ? [{ hostId: null }] : []),
              ],
              startsAt: studioRange(date, days),
              status: { in: ['scheduled', 'live', 'completed'] },
            },
            orderBy: { startsAt: 'asc' },
            select: {
              id: true,
              title: true,
              startsAt: true,
              duration: true,
              status: true,
              plan: { select: { name: true } },
              enrollments: { select: { user: { select: { id: true, name: true } } } },
            },
          }),
          recordFilters.length
            ? tx.coachRecord.findMany({
                where: {
                  coachId: actor.id,
                  member: { studioId: studio.id },
                  OR: recordFilters,
                },
                select: {
                  id: true,
                  memberId: true,
                  coachId: true,
                  title: true,
                  notes: true,
                  priority: true,
                  kind: true,
                  createdAt: true,
                  completedAt: true,
                  dueOn: true,
                  member: { select: { studioId: true, userId: true } },
                },
                orderBy: [{ dueOn: 'asc' }, { priority: 'asc' }, { createdAt: 'desc' }],
              })
            : Promise.resolve([]),
        ]);
        const byUser = new Map(plans.map((p) => [p.userId, p.plan.name]));
        const journals = new Map(shared.map((p) => [p.userId, p.weeklyMeals]));
        const memberById = new Map(members.map((m) => [m.id, m]));
        const visibleRecords = records.filter((r) => {
          const member = memberById.get(r.memberId);
          return (
            !!member &&
            isCoachDayTaskVisible(
              {
                kind: r.kind,
                coachId: r.coachId,
                dueOn: r.dueOn,
                createdAt: r.createdAt,
                studioId: r.member.studioId,
                userId: r.member.userId,
                primaryCoach: member.primaryCoach,
              },
              studio.id,
              actor.id,
              admin,
            )
          );
        });
        return {
          today,
          clients: members.map((m) => {
            const id = m.userId!;
            const week = mealWeekSchema.safeParse(journals.get(id));
            const planned = week.success && week.data.some((d) => Object.values(d).some(Boolean));
            return {
              id,
              memberId: m.id,
              name: m.name,
              goal: m.goal,
              plan: byUser.get(id) ?? null,
              nutrition: !journals.has(id) ? 'private' : planned ? 'planned' : 'pending',
            };
          }),
          sessions: sessions.map(({ startsAt, enrollments, plan, ...s }) => ({
            ...s,
            startsAt: startsAt.toISOString(),
            participants: enrollments.map((e) => e.user),
            plan: plan?.name ?? null,
          })),
          records: visibleRecords.map(({ member, createdAt, completedAt, ...r }) => ({
            id: r.id,
            title: r.title,
            notes: r.notes,
            priority: r.priority,
            kind: r.kind,
            dueOn: r.dueOn,
            userId: member.userId!,
            createdAt: createdAt.toISOString(),
            completedAt: completedAt?.toISOString() ?? null,
          })),
        } satisfies CoachDay;
      },
      { isolationLevel: 'Serializable' },
    );
    return Response.json(data, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return safeError(e);
  }
}
async function post(request: Request) {
  try {
    const { id: coachId } = await requireUser();
    const c = recordCommand.parse(await readJson(request));
    await rateLimit(coachId, 'coach-record', 60);
    const id = await db.$transaction(
      async (tx) => {
        const { studio, admin, where } = await scope(tx, coachId);
        const missing = new ApiError(404, 'Client or record unavailable.');
        let targetId: string;
        if (c.action === 'task' || c.action === 'note') {
          const member = await tx.studioMember.findFirst({
            where: { AND: [where, { userId: c.userId }] },
            select: {
              id: true,
              primaryCoach: { select: { coachId: true, assignedAt: true } },
            },
          });
          if (!member) throw missing;
          if (c.action === 'task') {
            const assignedAt = taskAssignmentWindowStart(member.primaryCoach, coachId, admin);
            if (assignedAt === null) throw missing;
            if (assignedAt && c.dueOn < studioToday(assignedAt)) {
              throw new ApiError(400, 'Choose a due date on or after the assignment date.');
            }
          }
          const record = await tx.coachRecord.create({
            data: {
              memberId: member.id,
              coachId,
              kind: c.action,
              title: c.title,
              notes: c.notes,
              priority: c.action === 'task' ? c.priority : 'normal',
              dueOn: c.action === 'task' ? c.dueOn : null,
            },
          });
          targetId = record.id;
        } else {
          targetId = c.id;
          const owned = { id: c.id, coachId, member: where };
          const existing = await tx.coachRecord.findFirst({
            where: owned,
            select: {
              id: true,
              kind: true,
              coachId: true,
              dueOn: true,
              createdAt: true,
              member: {
                select: {
                  studioId: true,
                  userId: true,
                  primaryCoach: { select: { coachId: true, assignedAt: true } },
                },
              },
            },
          });
          if (!existing) throw missing;
          if (c.action === 'complete' && existing.kind !== 'task') throw missing;
          if (
            !isCoachDayTaskVisible(
              {
                kind: existing.kind,
                coachId: existing.coachId,
                dueOn: existing.dueOn,
                createdAt: existing.createdAt,
                studioId: existing.member.studioId,
                userId: existing.member.userId,
                primaryCoach: existing.member.primaryCoach,
              },
              studio.id,
              coachId,
              admin,
            )
          ) {
            throw missing;
          }
          const result =
            c.action === 'delete'
              ? await tx.coachRecord.deleteMany({ where: owned })
              : await tx.coachRecord.updateMany({
                  where: { ...owned, kind: 'task' },
                  data: { completedAt: c.done ? new Date() : null },
                });
          if (!result.count) throw missing;
        }
        await tx.auditEvent.create({
          data: { actorId: coachId, targetId, action: 'coachRecord.' + c.action },
        });
        return targetId;
      },
      { isolationLevel: 'Serializable' },
    );
    return Response.json({ id });
  } catch (e) {
    return safeError(e);
  }
}
export const GET = loggedRoute('/api/coach-day', get);
export const POST = loggedRoute('/api/coach-day', post);
