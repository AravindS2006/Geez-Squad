import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, checkOrigin, rateLimit, requireUser, safeError } from '@/lib/security';
import { requireStudio } from '@/lib/studio-access';
import {
  SHOWCASE_IMAGE_MAX_BYTES,
  SHOWCASE_IMAGE_TYPES,
  showcaseImageUrl,
  sniffImageType,
} from '@/lib/showcase';

const MAX_IMAGES_PER_STUDIO = 240;
const ORPHAN_GRACE_MS = 24 * 3600_000;

async function readImage(request: Request) {
  const declared = request.headers.get('content-type')?.split(';')[0].trim() ?? '';
  if (!(SHOWCASE_IMAGE_TYPES as readonly string[]).includes(declared))
    throw new ApiError(415, 'Upload a JPEG, PNG or WebP photo.');
  if (Number(request.headers.get('content-length') || 0) > SHOWCASE_IMAGE_MAX_BYTES)
    throw new ApiError(413, 'This photo is too large.');
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'Choose a photo to upload.');
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.length;
    if (length > SHOWCASE_IMAGE_MAX_BYTES) {
      await reader.cancel();
      throw new ApiError(413, 'This photo is too large.');
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(Buffer.concat(chunks));
  const actual = sniffImageType(bytes);
  if (!actual || actual !== declared)
    throw new ApiError(415, 'This file is not a supported photo.');
  return { bytes, contentType: actual };
}

/** Stores one browser-resized photo for a showcase entry (admins only). */
async function post(request: Request) {
  try {
    checkOrigin(request);
    const actor = await requireUser();
    await rateLimit(actor.id, 'showcase-image', 20);
    const { bytes, contentType } = await readImage(request);
    const image = await db.$transaction(
      async (tx) => {
        const { studio } = await requireStudio(actor.id, 'admin', undefined, tx);
        // Photos uploaded but never attached to an entry are cleared after a day.
        await tx.showcaseImage.deleteMany({
          where: {
            studioId: studio.id,
            entries: { none: {} },
            createdAt: { lt: new Date(Date.now() - ORPHAN_GRACE_MS) },
          },
        });
        if (
          (await tx.showcaseImage.count({ where: { studioId: studio.id } })) >=
          MAX_IMAGES_PER_STUDIO
        )
          throw new ApiError(409, 'The photo library is full. Remove unused entries first.');
        const created = await tx.showcaseImage.create({
          data: {
            studioId: studio.id,
            contentType,
            size: bytes.length,
            data: bytes,
            createdById: actor.id,
          },
          select: { id: true },
        });
        await tx.auditEvent.create({
          data: { actorId: actor.id, targetId: created.id, action: 'showcase.uploadImage' },
        });
        return created;
      },
      { isolationLevel: 'Serializable' },
    );
    return NextResponse.json({ id: image.id, url: showcaseImageUrl(image.id) });
  } catch (e) {
    return safeError(e);
  }
}

export const POST = loggedRoute('/api/showcase/images', post);
