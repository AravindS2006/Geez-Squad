import 'server-only';
/**
 * Who may use the studio community and whom each person may message.
 *
 * Community: anyone with current studio access (admin, coach or connected trainee) reads and
 * posts in their own studio only. Admins and coaches moderate (pin, delete, challenges).
 *
 * Direct messages, rechecked on every read and send:
 * - a trainee ↔ their current primary coach, and ↔ the studio's admins;
 * - coaches and admins ↔ each other;
 * - a coach ↔ their assigned trainees; an admin ↔ every connected trainee.
 * A reassigned coach loses the thread with that trainee; nothing is deleted.
 */
import type { Prisma } from '@prisma/client';
import { ApiError } from './security';
import { coachTraineeWhere, studioAccess } from './studio-access';

type Tx = Prisma.TransactionClient;
export type CommunityAccess = NonNullable<Awaited<ReturnType<typeof studioAccess>>>;

export async function requireCommunity(actorId: string, tx: Tx): Promise<CommunityAccess> {
  const access = await studioAccess(actorId, undefined, tx);
  if (!access) throw new ApiError(403, 'Connect to a studio to join its community.');
  return access;
}

export type Contact = {
  id: string;
  name: string;
  role: 'admin' | 'coach' | 'trainee';
  label: string;
};

export async function messageContacts(
  tx: Tx,
  access: CommunityAccess,
  actorId: string,
): Promise<Contact[]> {
  const studioId = access.studio.id;
  const grants = await tx.studioRoleGrant.findMany({
    where: { studioId, status: 'active', role: { in: ['admin', 'coach'] } },
    select: { userId: true, role: true },
  });
  const staffRole = new Map<string, 'admin' | 'coach'>();
  for (const g of grants)
    if (g.role === 'admin' || !staffRole.has(g.userId))
      staffRole.set(g.userId, g.role as 'admin' | 'coach');
  staffRole.set(access.studio.ownerId, 'admin');
  const roles = new Map<string, { role: Contact['role']; label: string }>();
  if (access.coach) {
    for (const [userId, role] of staffRole)
      roles.set(userId, { role, label: role === 'admin' ? 'Studio admin' : 'Coach' });
    const trainees = await tx.studioMember.findMany({
      where: coachTraineeWhere(studioId, actorId, access.admin),
      select: { userId: true },
      take: 500,
    });
    for (const t of trainees)
      if (t.userId && !roles.has(t.userId))
        roles.set(t.userId, { role: 'trainee', label: 'Trainee' });
  } else {
    for (const [userId, role] of staffRole)
      if (role === 'admin') roles.set(userId, { role, label: 'Studio admin' });
    const member = await tx.studioMember.findUnique({
      where: { studioId_userId: { studioId, userId: actorId } },
      include: { primaryCoach: true },
    });
    const coachId = member?.primaryCoach?.coachId;
    if (coachId && staffRole.has(coachId))
      roles.set(coachId, { role: staffRole.get(coachId)!, label: 'Your coach' });
  }
  roles.delete(actorId);
  if (!roles.size) return [];
  const users = await tx.user.findMany({
    where: { id: { in: [...roles.keys()] } },
    select: { id: true, name: true },
  });
  return users
    .map((u) => ({ id: u.id, name: u.name, ...roles.get(u.id)! }))
    .sort((a, b) => {
      const rank = (c: Contact) => (c.label === 'Your coach' ? 0 : c.role === 'trainee' ? 2 : 1);
      return rank(a) - rank(b) || a.name.localeCompare(b.name);
    });
}

export async function requireMessagePeer(
  tx: Tx,
  access: CommunityAccess,
  actorId: string,
  peerId: string,
) {
  const contact = (await messageContacts(tx, access, actorId)).find((c) => c.id === peerId);
  if (!contact) throw new ApiError(404, 'You can’t message this person.');
  return contact;
}
