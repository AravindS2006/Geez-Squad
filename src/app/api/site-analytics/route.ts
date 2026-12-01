import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, requireUser, safeError } from '@/lib/security';
import { requireStudio } from '@/lib/studio-access';
import { landingStudioId } from '@/lib/showcase-server';
import { visitorCounts } from '@/lib/site-analytics';
import { loadVisitorCounts } from '@/lib/site-analytics-server';

/**
 * Administration → Site visitors. Studio admins only, and only their own studio's visitors:
 * an admin of a studio that does not own the public site gets zeros with `landing` false,
 * never another studio's numbers.
 */
async function handleGET() {
  try {
    const actor = await requireUser();
    await rateLimit(actor.id, 'site-analytics', 40);
    const { studio } = await requireStudio(actor.id, 'admin');
    const now = new Date();
    const landing = (await landingStudioId()) === studio.id;
    const visitors = landing ? await loadVisitorCounts(studio.id, now) : visitorCounts([], now);
    return NextResponse.json(
      { visitors, landing, generatedAt: now.toISOString() },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/site-analytics', handleGET);
