import 'server-only';
import type { Prisma } from '@prisma/client';
import { ApiError } from './security';
import { requireStudio } from './studio-access';

type Store = Prisma.TransactionClient;

/**
 * A studio member the actor may coach on the studio floor: any active member for an admin,
 * otherwise only members whose current primary coach is the actor. Works for members with
 * and without an app account; a revoked trainee grant ends access. Others get 404.
 */
export async function requireMemberCoaching(actorId: string, memberId: string, store: Store) {
  const access = await requireStudio(actorId, 'coach', undefined, store);
  const member = await store.studioMember.findFirst({
    where: {
      id: memberId,
      studioId: access.studio.id,
      status: 'active',
      ...(access.admin ? {} : { primaryCoach: { coachId: actorId } }),
    },
    select: { id: true, name: true, goal: true, userId: true, joinedOn: true },
  });
  if (!member) throw new ApiError(404, 'This member is not assigned to you.');
  if (member.userId) {
    const grant = await store.studioRoleGrant.findUnique({
      where: {
        studioId_userId_role: {
          studioId: access.studio.id,
          userId: member.userId,
          role: 'trainee',
        },
      },
      select: { status: true },
    });
    if (grant && grant.status !== 'active')
      throw new ApiError(404, 'This member is not assigned to you.');
  }
  return { access, member };
}
