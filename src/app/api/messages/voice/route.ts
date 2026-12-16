import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, checkOrigin, rateLimit, requireUser, safeError } from '@/lib/security';
import { requireCommunity, requireMessagePeer } from '@/lib/community-access';
import { voiceLimit, voiceRate, waveAudio } from '@/lib/voice-note';

const id = z.string().min(1).max(100);

async function readSamples(request: Request) {
  if (request.headers.get('content-type') !== 'application/octet-stream')
    throw new ApiError(415, 'Use a voice recording.');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Missing recording.');
  const bytes = new Uint8Array(voiceLimit);
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    if (length + part.value.length > voiceLimit) {
      await reader.cancel();
      throw new ApiError(413, 'Record up to 30 seconds.');
    }
    bytes.set(part.value, length);
    length += part.value.length;
  }
  if (length < voiceRate / 2 || length % 2)
    throw new ApiError(400, 'Record at least a quarter of a second.');
  return bytes.slice(0, length);
}

export const POST = loggedRoute('/api/messages/voice', async (request) => {
  try {
    checkOrigin(request);
    const actor = await requireUser();
    const recipientId = id.parse(new URL(request.url).searchParams.get('to'));
    await rateLimit(actor.id, 'voice-note', 8);
    const samples = await readSamples(request);
    const message = await db.$transaction(async (tx) => {
      const access = await requireCommunity(actor.id, tx);
      await requireMessagePeer(tx, access, actor.id, recipientId);
      return tx.directMessage.create({
        data: {
          studioId: access.studio.id,
          senderId: actor.id,
          recipientId,
          text: 'Voice note',
          voice: { create: { samples } },
        },
        select: { id: true },
      });
    });
    return NextResponse.json(message);
  } catch (error) {
    return safeError(error);
  }
});

export const GET = loggedRoute('/api/messages/voice', async (request) => {
  try {
    const actor = await requireUser();
    const messageId = id.parse(new URL(request.url).searchParams.get('id'));
    const voice = await db.$transaction(async (tx) => {
      const access = await requireCommunity(actor.id, tx);
      const msg = await tx.directMessage.findFirst({
        where: {
          id: messageId,
          studioId: access.studio.id,
          OR: [{ senderId: actor.id }, { recipientId: actor.id }],
        },
        select: { senderId: true, recipientId: true },
      });
      if (!msg) throw new ApiError(404, 'Voice note unavailable.');
      await requireMessagePeer(
        tx,
        access,
        actor.id,
        msg.senderId === actor.id ? msg.recipientId : msg.senderId,
      );
      return tx.voiceNote.findUnique({ where: { messageId } });
    });
    if (!voice) throw new ApiError(404, 'Voice note unavailable.');
    return new Response(waveAudio(voice.samples), {
      headers: {
        'Content-Type': 'audio/wav',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return safeError(error);
  }
});
