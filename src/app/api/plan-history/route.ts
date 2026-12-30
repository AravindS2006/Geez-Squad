import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { customDefinition } from '@/lib/exercise-access';
import { ApiError, rateLimit, requireUser, safeError } from '@/lib/security';
import { requireTraineeAccess, studioAccess } from '@/lib/studio-access';
import {
  decodePlanHistoryCursor,
  encodePlanHistoryCursor,
  planHistoryQuerySchema,
  planVersionView,
  referencedCustomExerciseIds,
} from '@/lib/plan-history';

/**
 * Dated workout plan snapshot history for one trainee.
 * - Self: versions from the user's current active studio (empty if not in a studio).
 * - Admin: all versions for a linked active trainee in their studio.
 * - Primary coach: versions assigned at or after their current assignment began.
 * - Unassigned coach, cross-studio actor, or removed trainee: 404 (trainee querying another: 403).
 */
async function handleGET(request: Request) {
  try {
    const actor = await requireUser();
    await rateLimit(actor.id, 'plan-history', 30);
    const params = new URL(request.url).searchParams;
    const rawUserId = params.get('userId');
    const rawLimit = params.get('limit');
    const rawCursor = params.get('cursor');
    const query = planHistoryQuerySchema.parse({
      ...(rawUserId !== null ? { userId: rawUserId } : {}),
      ...(rawLimit !== null ? { limit: rawLimit } : {}),
      ...(rawCursor !== null ? { cursor: rawCursor } : {}),
    });
    const decodedCursor = query.cursor ? decodePlanHistoryCursor(query.cursor) : null;
    if (query.cursor && !decodedCursor) throw new ApiError(400, 'Invalid history cursor.');
    const targetUserId = query.userId ?? actor.id;

    const payload = await db.$transaction(async (tx) => {
      const access = await studioAccess(actor.id, undefined, tx);
      let since: Date | null = null;
      if (targetUserId === actor.id) {
        if (!access?.studio) return { versions: [], customExercises: [], nextCursor: null };
      } else {
        if (!access?.studio)
          throw new ApiError(
            403,
            'An active studio coaching role is required.',
            'STUDIO_ACCESS_REQUIRED',
          );
        const target = await requireTraineeAccess(actor.id, access.studio.id, targetUserId, tx);
        since = target.since;
      }

      const scope: Prisma.PlanVersionWhereInput = {
        studioId: access.studio.id,
        userId: targetUserId,
        ...(since ? { assignedAt: { gte: since } } : {}),
      };
      const cursorWhere: Prisma.PlanVersionWhereInput | undefined = decodedCursor
        ? {
            OR: [
              { assignedAt: { lt: decodedCursor.at } },
              { assignedAt: decodedCursor.at, id: { lt: decodedCursor.id } },
            ],
          }
        : undefined;

      const [rows, assignment] = await Promise.all([
        tx.planVersion.findMany({
          where: { AND: [scope, ...(cursorWhere ? [cursorWhere] : [])] },
          orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
          take: query.limit + 1,
        }),
        tx.planAssignment.findUnique({
          where: { studioId_userId: { studioId: access.studio.id, userId: targetUserId } },
          select: { planId: true, assignedAt: true },
        }),
      ]);

      const page = rows.slice(0, query.limit);
      const authorIds = [...new Set(page.map((row) => row.assignedById))];
      const authors = authorIds.length
        ? await tx.user.findMany({
            where: { id: { in: authorIds } },
            select: { id: true, name: true },
          })
        : [];
      const names = new Map(authors.map((author) => [author.id, author.name]));

      let currentMatched = false;
      const versions = page.map((row) => {
        const matchesCurrent =
          !currentMatched &&
          assignment !== null &&
          assignment.planId === row.planId &&
          assignment.assignedAt.getTime() === row.assignedAt.getTime();
        if (matchesCurrent) currentMatched = true;
        return planVersionView(row, names, matchesCurrent);
      });

      const customIds = referencedCustomExerciseIds(versions);
      const customExercises = customIds.size
        ? (
            await tx.customExercise.findMany({
              where: { studioId: access.studio.id, id: { in: [...customIds] } },
              orderBy: { name: 'asc' },
            })
          ).map(customDefinition)
        : [];

      const last = page.at(-1);
      return {
        versions,
        customExercises,
        nextCursor: rows.length > query.limit && last ? encodePlanHistoryCursor(last) : null,
      };
    });

    return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/plan-history', handleGET);
