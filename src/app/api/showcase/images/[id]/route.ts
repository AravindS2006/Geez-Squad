import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, requireUser, safeError } from '@/lib/security';
import { requireStudio } from '@/lib/studio-access';

/**
 * Serves a showcase photo. Photos of published entries are public (the landing page shows
 * them); any other photo is visible only to an admin of its studio, for previews.
 */
async function get(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    if (!/^[a-z0-9]{8,40}$/i.test(id)) throw new ApiError(404, 'Photo unavailable.');
    const image = await db.showcaseImage.findUnique({
      where: { id },
      select: {
        studioId: true,
        contentType: true,
        data: true,
        _count: { select: { entries: { where: { published: true } } } },
      },
    });
    if (!image) throw new ApiError(404, 'Photo unavailable.');
    const isPublic = image._count.entries > 0;
    if (!isPublic) {
      const actor = await requireUser().catch(() => {
        throw new ApiError(404, 'Photo unavailable.');
      });
      await requireStudio(actor.id, 'admin', image.studioId).catch(() => {
        throw new ApiError(404, 'Photo unavailable.');
      });
    }
    return new Response(new Uint8Array(image.data), {
      headers: {
        'Content-Type': image.contentType,
        // Photos are immutable (a new upload gets a new id); drafts stay out of shared caches.
        'Cache-Control': isPublic
          ? 'public, max-age=86400, stale-while-revalidate=604800'
          : 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': 'inline',
      },
    });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/showcase/images/[id]', get);
