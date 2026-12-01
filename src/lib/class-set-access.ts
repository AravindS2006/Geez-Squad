import 'server-only';
import type { Prisma } from '@prisma/client';
import { classAccessGrants, classPermissionsFromGrants } from './studio-access';

/**
 * Whether the actor manages a class's sets for one enrolled trainee: the class's host coach
 * or an admin of its (open) studio, the same rule as the session report. Used for the coach's
 * count corrections, so the coach who ran the session can fix a miscounted set even when
 * someone else is the trainee's primary coach. Trainee status never grants it.
 */
export async function managesClassSets(
  tx: Prisma.TransactionClient,
  actorId: string,
  classId: string,
  userId: string,
) {
  const item = await tx.classSession.findUnique({
    where: { id: classId },
    select: {
      studioId: true,
      hostId: true,
      studio: { select: { ownerId: true, status: true } },
      enrollments: { where: { userId }, select: { userId: true } },
    },
  });
  if (!item || !item.enrollments.length) return false;
  const grants = await classAccessGrants(item.studioId, actorId, tx);
  return classPermissionsFromGrants(item, actorId, grants).canManage;
}
