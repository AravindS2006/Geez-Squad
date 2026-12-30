import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { requireUser, readJson, safeError, ApiError, rateLimit } from '@/lib/security';
import { studioAccess } from '@/lib/studio-access';
import { healthChange } from '@/lib/health-import';

async function recipient(tx: Prisma.TransactionClient, userId: string) {
  const access = await studioAccess(userId, undefined, tx);
  if (!access?.trainee) return null;
  const studioId = access.studio.id;
  const link = await tx.primaryCoachAssignment.findFirst({
    where: { member: { studioId, userId, status: 'active' } },
    include: { coach: { select: { name: true } } },
  });
  if (!link || !(await studioAccess(link.coachId, studioId, tx))?.coach) return null;
  return link;
}
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const userId = new URL(request.url).searchParams.get('userId') || actor.id;
    return await db.$transaction(async (tx) => {
      const link = await recipient(tx, userId);
      const own = actor.id === userId;
      if (!own && link?.coachId !== actor.id)
        throw new ApiError(404, 'No shared activity available.');
      const days = await tx.healthDay.findMany({
        where: {
          userId,
          ...(own
            ? {}
            : { sharedCoachId: actor.id, assignmentId: link!.id, assignedAt: link!.assignedAt }),
        },
        orderBy: [{ date: 'desc' }, { source: 'asc' }],
        take: 31,
      });
      return NextResponse.json(
        {
          coach: own && link ? { id: link.coachId, name: link.coach.name } : null,
          days: days.map(
            ({
              id,
              date,
              steps,
              sleepMinutes,
              activeKcal,
              source,
              sharedCoachId,
              assignmentId,
              assignedAt,
            }) => ({
              id,
              date,
              steps,
              sleepMinutes,
              activeKcal,
              source,
              shared:
                !!link &&
                link.id === assignmentId &&
                link.coachId === sharedCoachId &&
                link.assignedAt.getTime() === assignedAt?.getTime(),
            }),
          ),
        },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    });
  } catch (error) {
    return safeError(error);
  }
}
async function post(request: Request) {
  try {
    const { id: userId } = await requireUser();
    await rateLimit(userId, 'health-days', 20);
    const change = healthChange.parse(await readJson(request));
    const clear = { sharedCoachId: null, assignedAt: null, assignmentId: null };
    await db.$transaction(
      async (tx) => {
        if (change.action === 'import') {
          const { source, days } = change.file;
          const now = new Date();
          for (const day of days) {
            if (Date.parse(day.date) > now.getTime() + 14 * 3600000)
              throw new ApiError(400, 'Check the dates in your file.');
            const values = {
              steps: null,
              sleepMinutes: null,
              activeKcal: null,
              ...day,
              ...clear,
              importedAt: now,
            };
            // New IDs prevent an old preview in another tab from sharing replacement data.
            await tx.healthDay.deleteMany({ where: { userId, source, date: day.date } });
            await tx.healthDay.create({ data: { userId, source, ...values } });
          }
        } else if (change.action === 'share') {
          const link = await recipient(tx, userId);
          if (!link || link.coachId !== change.coachId)
            throw new ApiError(409, 'Your coach assignment changed. Refresh first.');
          const updated = await tx.healthDay.updateMany({
            where: { userId, id: { in: change.ids } },
            data: {
              sharedCoachId: link.coachId,
              assignmentId: link.id,
              assignedAt: link.assignedAt,
            },
          });
          if (updated.count !== change.ids.length)
            throw new ApiError(409, 'Refresh your activity first.');
        } else if (change.action === 'revoke')
          await tx.healthDay.updateMany({ where: { userId }, data: clear });
        else await tx.healthDay.deleteMany({ where: { userId } });
        await tx.auditEvent.create({
          data: { actorId: userId, targetId: userId, action: 'health.' + change.action },
        });
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json({ ok: true });
  } catch (error) {
    return safeError(error);
  }
}
export const GET = loggedRoute('/api/health-days', get);
export const POST = loggedRoute('/api/health-days', post);
