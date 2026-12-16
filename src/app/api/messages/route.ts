import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { messageContacts, requireCommunity, requireMessagePeer } from '@/lib/community-access';
import { messageSendSchema, type ContactView, type MessageView } from '@/lib/community';

const id = z.string().min(1).max(100);

/**
 * Without `with`: the people the actor may message, each with unread count and last
 * message. With `with=<userId>`: that thread (latest 150, oldest first), marking the
 * peer's messages read. Peer access is rechecked on every call.
 */
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const peer = new URL(request.url).searchParams.get('with');
    const result = await db.$transaction(async (tx) => {
      const access = await requireCommunity(actor.id, tx);
      const studioId = access.studio.id;
      if (peer) {
        const peerId = id.parse(peer);
        const contact = await requireMessagePeer(tx, access, actor.id, peerId);
        const rows = await tx.directMessage.findMany({
          where: {
            studioId,
            OR: [
              { senderId: actor.id, recipientId: peerId },
              { senderId: peerId, recipientId: actor.id },
            ],
          },
          orderBy: { createdAt: 'desc' },
          include: { voice: { select: { messageId: true } } },
          take: 150,
        });
        await tx.directMessage.updateMany({
          where: { studioId, senderId: peerId, recipientId: actor.id, readAt: null },
          data: { readAt: new Date() },
        });
        return {
          contact,
          messages: rows.reverse().map((m): MessageView => ({
            id: m.id,
            voice: !!m.voice,
            text: m.text,
            createdAt: m.createdAt.toISOString(),
            mine: m.senderId === actor.id,
            readAt: m.readAt?.toISOString() ?? null,
          })),
        };
      }
      const contacts = await messageContacts(tx, access, actor.id);
      const ids = contacts.map((c) => c.id);
      const [unread, recent] = await Promise.all([
        tx.directMessage.groupBy({
          by: ['senderId'],
          where: { studioId, recipientId: actor.id, readAt: null, senderId: { in: ids } },
          _count: { _all: true },
        }),
        tx.directMessage.findMany({
          where: {
            studioId,
            OR: [
              { senderId: actor.id, recipientId: { in: ids } },
              { recipientId: actor.id, senderId: { in: ids } },
            ],
          },
          orderBy: { createdAt: 'desc' },
          take: 400,
        }),
      ]);
      const unreadBy = new Map(unread.map((u) => [u.senderId, u._count._all]));
      const views: ContactView[] = contacts.map((c) => {
        const last = recent.find((m) => m.senderId === c.id || m.recipientId === c.id);
        return {
          ...c,
          unread: unreadBy.get(c.id) ?? 0,
          last: last
            ? {
                text: last.text.slice(0, 120),
                createdAt: last.createdAt.toISOString(),
                mine: last.senderId === actor.id,
              }
            : null,
        };
      });
      views.sort(
        (a, b) =>
          (b.last ? Date.parse(b.last.createdAt) : 0) - (a.last ? Date.parse(a.last.createdAt) : 0),
      );
      return { contacts: views, me: actor.id };
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return safeError(e);
  }
}

async function post(request: Request) {
  try {
    const actor = await requireUser();
    const data = messageSendSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'direct-message', 60);
    const message = await db.$transaction(async (tx) => {
      const access = await requireCommunity(actor.id, tx);
      await requireMessagePeer(tx, access, actor.id, data.recipientId);
      return tx.directMessage.create({
        data: {
          studioId: access.studio.id,
          senderId: actor.id,
          recipientId: data.recipientId,
          text: data.text,
        },
      });
    });
    return NextResponse.json({
      ok: true,
      message: {
        id: message.id,
        text: message.text,
        createdAt: message.createdAt.toISOString(),
        mine: true,
        readAt: null,
      } satisfies MessageView,
    });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/messages', get);
export const POST = loggedRoute('/api/messages', post);
