import { NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, requireUser, safeError, readJson, rateLimit } from '@/lib/security';
import { requireCommunity } from '@/lib/community-access';
import { coachTraineeWhere, requireTraineeAccess, studioAccess } from '@/lib/studio-access';
import { studioToday } from '@/lib/studio-operations';
import {
  feedbackCommand,
  editWindow,
  type Feed,
  type Visit,
  type Review,
  type Answers,
} from '@/lib/feedback';

type Tx = Prisma.TransactionClient;
// A live consent event can only occur in a running class. A booking alone is not attendance.
async function visits(
  tx: Tx,
  studioId: string,
  userId?: string,
  sessionId?: string,
): Promise<Visit[]> {
  const now = new Date();
  const sourceId = sessionId?.slice(sessionId.indexOf(':') + 1);
  const [live, floor, classes] = await Promise.all([
    tx.enrollment.findMany({
      where: {
        userId,
        classId: sourceId,
        class: { studioId, status: 'completed', endedAt: { lte: now }, hostId: { not: null } },
      },
      select: {
        userId: true,
        consentAt: true,
        class: { select: { id: true, hostId: true, title: true, startsAt: true } },
      },
    }),
    tx.studioSession.findMany({
      where: {
        studioId,
        id: sourceId,
        member: { studioId, userId: userId ?? { not: null } },
        endedAt: { lte: now },
      },
      select: {
        id: true,
        date: true,
        focus: true,
        coachId: true,
        mode: true,
        member: { select: { userId: true } },
      },
    }),
    tx.studioBooking.findMany({
      where: {
        classId: sourceId,
        status: 'booked',
        member: { studioId, userId: userId ?? { not: null } },
        class: { studioId, status: 'completed', hostId: { not: null }, startsAt: { lte: now } },
      },
      select: {
        memberId: true,
        member: { select: { userId: true } },
        class: { select: { id: true, title: true, hostId: true, startsAt: true, duration: true } },
      },
    }),
  ]);
  const attendance = classes.length
    ? await tx.studioAttendance.findMany({
        where: {
          studioId,
          memberId: { in: classes.map((b) => b.memberId) },
          date: { in: classes.map((b) => studioToday(b.class.startsAt)) },
        },
        select: { memberId: true, date: true },
      })
    : [];
  const present = new Set(attendance.map((a) => a.memberId + ':' + a.date));
  const rows = [
    ...live.map((e) => ({
      id: 'live:' + e.class.id,
      clientId: e.userId,
      coachId: e.class.hostId!,
      date: studioToday(e.class.startsAt),
      attended: !!e.consentAt,
      title: e.class.title,
    })),
    ...floor.map((e) => ({
      id: 'floor:' + e.id,
      clientId: e.member.userId!,
      coachId: e.coachId,
      date: e.date,
      attended: true,
      title: e.focus || (e.mode === 'studio' ? 'Studio session' : 'Online session'),
    })),
    ...classes
      .filter((b) => b.class.startsAt.getTime() + 60000 * b.class.duration <= now.getTime())
      .map((b) => ({
        id: 'gym:' + b.class.id,
        clientId: b.member.userId!,
        coachId: b.class.hostId!,
        date: studioToday(b.class.startsAt),
        attended: present.has(b.memberId + ':' + studioToday(b.class.startsAt)),
        title: b.class.title,
      })),
  ].filter((v) => v.clientId !== v.coachId && (!sessionId || sessionId === v.id));
  const coaches = await tx.user.findMany({
    where: { id: { in: [...new Set(rows.map((v) => v.coachId))] } },
    select: { id: true, name: true },
  });
  const names = new Map(coaches.map((c) => [c.id, c.name]));
  return rows
    .filter((v) => names.has(v.coachId))
    .map((v) => ({ ...v, coach: names.get(v.coachId)! }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

async function get() {
  try {
    const { id } = await requireUser();
    const feed = await db.$transaction(async (tx): Promise<Feed> => {
      const access = await requireCommunity(id, tx);
      const studioId = access.studio.id;
      const assigned =
        access.coach && !access.admin
          ? await tx.studioMember.findMany({
              where: coachTraineeWhere(studioId, id, false),
              select: { userId: true },
            })
          : [];
      const rows = await tx.clientFeedback.findMany({
        where: {
          studioId,
          ...(!access.admin
            ? {
                OR: [
                  ...(access.trainee ? [{ clientId: id }] : []),
                  { coachId: id, clientId: { in: assigned.map((a) => a.userId!) } },
                ],
              }
            : {}),
        },
        include: {
          client: { select: { name: true } },
          coach: { select: { name: true } },
          tags: true,
          reply: true,
        },
        orderBy: { id: 'asc' },
      });
      const mine: Review[] = [],
        reviews: Review[] = [];
      for (const r of rows) {
        const own = r.clientId === id;
        const masked = !own && r.anonymous && r.coachId === id;
        if (masked && r.status === 'pending') continue;
        const tags = (category: string) =>
          r.tags.filter((t) => t.category === category).map((t) => t.tag);
        // Explicit projection. Anonymous text, session keys, timestamps and tag IDs never reach the rated coach.
        const item: Review = {
          id: r.id,
          coach: r.coach.name,
          coachId: r.coachId,
          client: masked ? 'Anonymous' : r.client.name,
          clientId: masked ? '' : r.clientId,
          sessionId: own ? r.sessionId : '',
          date: masked ? '' : studioToday(r.createdAt),
          comments: masked ? '' : r.comments,
          anonymous: r.anonymous,
          coachRating: r.coachRating,
          communicationRating: r.communicationRating,
          workoutRating: r.workoutRating,
          progressRating: r.progressRating,
          personalAttentionRating: r.personalAttentionRating,
          motivationRating: r.motivationRating,
          explanationRating: r.explanationRating,
          overallRating: r.overallRating,
          recommendCoach: r.recommendCoach,
          positive: tags('positive') as Answers['positive'],
          improve: tags('improve') as Answers['improve'],
          editable: own && !r.reply && Date.now() - r.createdAt.getTime() < editWindow,
          reply: r.reply?.response ?? '',
          canReply: r.coachId === id && !r.reply,
        };
        if (own) mine.push(item);
        else reviews.push(item);
      }
      const history =
        access.admin || access.trainee
          ? await visits(tx, studioId, access.admin ? undefined : id)
          : [];
      return {
        reviews,
        mine,
        sessions: access.trainee ? history.filter((v) => v.clientId === id && v.attended) : [],
        visits: access.admin ? history : [],
      };
    });
    return NextResponse.json(feed, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return safeError(e);
  }
}
async function post(request: Request) {
  try {
    const { id } = await requireUser();
    const cmd = feedbackCommand.parse(await readJson(request));
    await rateLimit(id, 'feedback', 40);
    await db.$transaction(async (tx) => {
      const access = await requireCommunity(id, tx);
      const studioId = access.studio.id;
      if (cmd.action === 'reply') {
        const where = { studioId, coachId: id, id: cmd.id, status: 'submitted' };
        const row = await tx.clientFeedback.findFirst({ where });
        if (!access.coach || !row) throw new ApiError(404, 'Feedback unavailable.');
        if (!access.admin) await requireTraineeAccess(id, studioId, row.clientId, tx);
        const locked = await tx.clientFeedback.updateMany({ where, data: { status: 'answered' } });
        if (!locked.count) throw new ApiError(409, 'Already answered.');
        await tx.coachFeedbackResponse.create({
          data: { feedbackId: cmd.id, coachId: id, response: cmd.response },
        });
        return;
      }
      if (!access.trainee) throw new ApiError(403, 'Client membership required.');
      const [session] = await visits(tx, studioId, id, cmd.sessionId);
      if (!session?.attended) throw new ApiError(403, 'Choose a completed session you attended.');
      const { positive, improve, ...answers } = cmd.answers;
      const key = { clientId: id, studioId, coachId: session.coachId, sessionId: session.id };
      const create = [...new Set(positive)]
        .map((tag) => ({ category: 'positive', tag: String(tag) }))
        .concat([...new Set(improve)].map((tag) => ({ category: 'improve', tag: String(tag) })));
      if (cmd.editId) {
        const updated = await tx.clientFeedback.updateMany({
          where: {
            ...key,
            id: cmd.editId,
            anonymous: answers.anonymous,
            status: { in: ['submitted', 'pending'] },
            createdAt: { gt: new Date(Date.now() - editWindow) },
          },
          data: answers,
        });
        if (!updated.count)
          throw new ApiError(409, 'The edit window has closed or privacy settings changed.');
        await tx.clientFeedback.update({
          where: { id: cmd.editId },
          data: { tags: { deleteMany: {}, create } },
        });
      } else {
        if (await tx.clientFeedback.findFirst({ where: key }))
          throw new ApiError(409, 'Feedback already submitted for this session.');
        await tx.clientFeedback.create({
          data: {
            ...key,
            ...answers,
            status: answers.anonymous ? 'pending' : 'submitted',
            tags: { create },
          },
        });
        // Release anonymous reviews together so a new review cannot be linked to a single session.
        if (answers.anonymous) {
          const pending = { studioId, coachId: session.coachId, status: 'pending' };
          const batch = await tx.clientFeedback.findMany({
            where: {
              ...pending,
              ...((await studioAccess(session.coachId, studioId, tx))?.admin
                ? {}
                : {
                    client: {
                      studioMembers: { some: coachTraineeWhere(studioId, session.coachId, false) },
                    },
                  }),
            },
            select: { id: true, clientId: true },
          });
          if (new Set(batch.map((r) => r.clientId)).size >= 3) {
            await tx.clientFeedback.updateMany({
              where: { ...pending, id: { in: batch.map((r) => r.id) } },
              data: { status: 'submitted' },
            });
          }
        }
      }
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e && typeof e === 'object' && 'code' in e && e.code === 'P2002')
      return safeError(new ApiError(409, 'Feedback already submitted.'));
    return safeError(e);
  }
}
export const GET = loggedRoute('/api/feedback', get);
export const POST = loggedRoute('/api/feedback', post);
