import 'server-only';
import { db } from './db';
import { logEvent } from './logger';
import { publicShowcase, toShowcaseEntry, type PublicShowcase } from './showcase';

const entrySelect = {
  id: true,
  kind: true,
  name: true,
  role: true,
  body: true,
  metric: true,
  extra: true,
  tags: true,
  instagram: true,
  month: true,
  imageId: true,
  position: true,
  published: true,
  updatedAt: true,
} as const;

/**
 * The studio whose showcase the public landing page shows: `LANDING_STUDIO_ID` when set,
 * otherwise the oldest active studio (the Geez Squad studio on a single-studio deployment).
 */
export async function landingStudioId(
  client: Pick<typeof db, 'studio'> = db,
): Promise<string | null> {
  const configured = process.env.LANDING_STUDIO_ID?.trim();
  const studio = await client.studio.findFirst({
    where: { status: 'active', ...(configured ? { id: configured } : {}) },
    orderBy: { createdAt: 'asc' },
    select: { id: true },
  });
  return studio?.id ?? null;
}

export async function loadShowcaseEntries(
  studioId: string,
  publishedOnly: boolean,
  client: Pick<typeof db, 'showcaseEntry'> = db,
) {
  const rows = await client.showcaseEntry.findMany({
    where: { studioId, ...(publishedOnly ? { published: true } : {}) },
    orderBy: [{ kind: 'asc' }, { position: 'asc' }, { createdAt: 'asc' }],
    select: entrySelect,
    take: 400,
  });
  return rows.map(toShowcaseEntry);
}

/** Public landing content. Any database problem falls back to the built-in content. */
export async function loadPublicShowcase(now: Date): Promise<PublicShowcase> {
  try {
    const studioId = await landingStudioId();
    // Every entry: publicShowcase shows published ones only and uses unpublished coach
    // entries to hide their built-in namesakes.
    return publicShowcase(studioId ? await loadShowcaseEntries(studioId, false) : [], now);
  } catch (error) {
    logEvent('warn', 'showcase_fallback', {
      error: error instanceof Error ? error.name : 'unknown',
    });
    return publicShowcase([], now);
  }
}
