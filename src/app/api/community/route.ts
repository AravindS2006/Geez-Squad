import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { requireCommunity } from '@/lib/community-access';
import {
  communityCommandSchema,
  leaderboard,
  REACTIONS,
  type ChallengeView,
  type CommunityFeed,
  type CommunityPostView,
  type PostKind,
  type Reaction,
} from '@/lib/community';
import { studioToday } from '@/lib/studio-operations';

const RATE: Record<string, number> = {
  post: 20,
  comment: 40,
  react: 120,
  logChallenge: 60,
};

/** The studio feed (latest 40 posts, pinned first) and active challenges. */
async function get() {
  try {
    const actor = await requireUser();
    const feed = await db.$transaction(async (tx): Promise<CommunityFeed> => {
      const access = await requireCommunity(actor.id, tx);
      const studioId = access.studio.id;
      const staff = new Set(
        (
          await tx.studioRoleGrant.findMany({
            where: { studioId, status: 'active', role: { in: ['admin', 'coach'] } },
            select: { userId: true },
          })
        ).map((g) => g.userId),
      );
      staff.add(access.studio.ownerId);
      const posts = await tx.communityPost.findMany({
        where: { studioId },
        orderBy: [{ pinned: 'desc' }, { createdAt: 'desc' }],
        take: 40,
        include: {
          author: { select: { id: true, name: true } },
          reactions: { select: { userId: true, emoji: true } },
          comments: {
            orderBy: { createdAt: 'desc' },
            take: 20,
            include: { author: { select: { id: true, name: true } } },
          },
          _count: { select: { comments: true } },
        },
      });
      const today = studioToday();
      const challenges = await tx.challenge.findMany({
        where: { studioId, endsOn: { gte: today } },
        orderBy: { endsOn: 'asc' },
        take: 6,
        include: { logs: { select: { userId: true, amount: true, createdAt: true }, take: 5000 } },
      });
      const logUsers = [...new Set(challenges.flatMap((c) => c.logs.map((l) => l.userId)))];
      const names = new Map(
        (
          await tx.user.findMany({
            where: { id: { in: logUsers } },
            select: { id: true, name: true },
          })
        ).map((u) => [u.id, u.name]),
      );
      return {
        studioName: access.studio.name,
        canModerate: access.coach,
        me: actor.id,
        posts: posts.map((p): CommunityPostView => {
          const reactions = Object.fromEntries(REACTIONS.map((r) => [r, 0])) as Record<
            Reaction,
            number
          >;
          for (const r of p.reactions)
            if ((REACTIONS as readonly string[]).includes(r.emoji))
              reactions[r.emoji as Reaction]++;
          return {
            id: p.id,
            kind: p.kind as PostKind,
            text: p.text,
            pinned: p.pinned,
            createdAt: p.createdAt.toISOString(),
            author: { id: p.author.id, name: p.author.name, staff: staff.has(p.author.id) },
            reactions,
            mine: p.reactions.filter((r) => r.userId === actor.id).map((r) => r.emoji as Reaction),
            comments: [...p.comments].reverse().map((c) => ({
              id: c.id,
              text: c.text,
              createdAt: c.createdAt.toISOString(),
              author: c.author,
            })),
            commentCount: p._count.comments,
            canDelete: p.authorId === actor.id || access.coach,
          };
        }),
        challenges: challenges.map((c): ChallengeView => ({
          id: c.id,
          title: c.title,
          description: c.description,
          unit: c.unit,
          goal: c.goal,
          startsOn: c.startsOn,
          endsOn: c.endsOn,
          myTotal: c.logs.filter((l) => l.userId === actor.id).reduce((t, l) => t + l.amount, 0),
          participants: new Set(c.logs.map((l) => l.userId)).size,
          leaders: leaderboard(c.logs, names),
        })),
      };
    });
    return NextResponse.json(feed, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return safeError(e);
  }
}

async function post(request: Request) {
  try {
    const actor = await requireUser();
    const c = communityCommandSchema.parse(await readJson(request));
    await rateLimit(actor.id, `community-${c.action}`, RATE[c.action] ?? 30);
    const result = await db.$transaction(async (tx) => {
      const access = await requireCommunity(actor.id, tx);
      const studioId = access.studio.id;
      const ownPost = async (id: string) => {
        const row = await tx.communityPost.findFirst({ where: { id, studioId } });
        if (!row) throw new ApiError(404, 'This post is no longer available.');
        return row;
      };
      const staffOnly = () => {
        if (!access.coach) throw new ApiError(403, 'Only coaches and admins can do this.');
      };
      switch (c.action) {
        case 'post': {
          if (c.kind === 'announcement') staffOnly();
          const created = await tx.communityPost.create({
            data: { studioId, authorId: actor.id, kind: c.kind, text: c.text },
          });
          return { id: created.id };
        }
        case 'react': {
          await ownPost(c.postId);
          const key = {
            postId_userId_emoji: { postId: c.postId, userId: actor.id, emoji: c.emoji },
          };
          const existing = await tx.communityReaction.findUnique({ where: key });
          if (existing) await tx.communityReaction.delete({ where: key });
          else
            await tx.communityReaction.create({
              data: { postId: c.postId, userId: actor.id, emoji: c.emoji },
            });
          return { reacted: !existing };
        }
        case 'comment': {
          await ownPost(c.postId);
          const created = await tx.communityComment.create({
            data: { postId: c.postId, authorId: actor.id, text: c.text },
          });
          return { id: created.id };
        }
        case 'deletePost': {
          const row = await ownPost(c.id);
          if (row.authorId !== actor.id) staffOnly();
          await tx.communityPost.delete({ where: { id: row.id } });
          if (row.authorId !== actor.id)
            await tx.auditEvent.create({
              data: { actorId: actor.id, targetId: row.id, action: 'community.deletePost' },
            });
          return {};
        }
        case 'deleteComment': {
          const row = await tx.communityComment.findFirst({
            where: { id: c.id, post: { studioId } },
          });
          if (!row) throw new ApiError(404, 'This comment is no longer available.');
          if (row.authorId !== actor.id) staffOnly();
          await tx.communityComment.delete({ where: { id: row.id } });
          return {};
        }
        case 'pin': {
          staffOnly();
          await ownPost(c.id);
          await tx.communityPost.update({ where: { id: c.id }, data: { pinned: c.pinned } });
          return {};
        }
        case 'createChallenge': {
          staffOnly();
          const created = await tx.challenge.create({
            data: {
              studioId,
              createdById: actor.id,
              title: c.title,
              description: c.description,
              unit: c.unit,
              goal: c.goal,
              startsOn: c.startsOn,
              endsOn: c.endsOn,
            },
          });
          await tx.auditEvent.create({
            data: { actorId: actor.id, targetId: created.id, action: 'community.createChallenge' },
          });
          return { id: created.id };
        }
        case 'deleteChallenge': {
          staffOnly();
          const row = await tx.challenge.findFirst({ where: { id: c.id, studioId } });
          if (!row) throw new ApiError(404, 'This challenge is no longer available.');
          await tx.challenge.delete({ where: { id: row.id } });
          await tx.auditEvent.create({
            data: { actorId: actor.id, targetId: row.id, action: 'community.deleteChallenge' },
          });
          return {};
        }
        case 'logChallenge': {
          const row = await tx.challenge.findFirst({ where: { id: c.challengeId, studioId } });
          if (!row) throw new ApiError(404, 'This challenge is no longer available.');
          const today = studioToday();
          if (today < row.startsOn || today > row.endsOn)
            throw new ApiError(409, 'This challenge is not running today.');
          await tx.challengeLog.create({
            data: { challengeId: row.id, userId: actor.id, amount: c.amount },
          });
          return {};
        }
      }
    });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/community', get);
export const POST = loggedRoute('/api/community', post);
