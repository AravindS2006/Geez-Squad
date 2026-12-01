import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, requireUser, safeError } from '@/lib/security';
import { requireStudio } from '@/lib/studio-access';
import { landingStudioId } from '@/lib/showcase-server';
import { buildSiteReport, RANGES } from '@/lib/site-analytics';
import { emptySiteRaw, loadSiteRaw } from '@/lib/site-analytics-server';

/**
 * Administration → Site traffic. Studio admins only, and only their own studio's events: an
 * admin of a studio that does not own the public site gets an empty report with `landing`
 * false, never another studio's numbers.
 */
async function handleGET(request: Request) {
  try {
    const actor = await requireUser();
    await rateLimit(actor.id, 'site-analytics', 40);
    const { studio } = await requireStudio(actor.id, 'admin');
    const asked = Number(new URL(request.url).searchParams.get('days'));
    const days = (RANGES as readonly number[]).includes(asked) ? asked : 7;
    const now = new Date();
    const landing = (await landingStudioId()) === studio.id;
    const report = buildSiteReport(
      landing ? await loadSiteRaw(studio.id, now, days) : emptySiteRaw(now, days),
    );
    return NextResponse.json(
      { report, landing, generatedAt: now.toISOString() },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/site-analytics', handleGET);
