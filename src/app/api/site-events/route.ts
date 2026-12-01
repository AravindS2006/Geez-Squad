import { loggedRoute } from '@/lib/request-log';
import { ApiError, checkOrigin, localRateLimit, rateLimit, safeError } from '@/lib/security';
import { clientAddress, clientAddressKey, readBoundedBody } from '@/lib/client-error-report';
import { landingStudioId } from '@/lib/showcase-server';
import {
  isBot,
  optedOut,
  SITE_EVENT_LIMITS,
  SITE_EVENT_MAX_BYTES,
  siteBatchSchema,
  studioClock,
} from '@/lib/site-analytics';
import { recordSiteBatch } from '@/lib/site-analytics-server';
import { dailyVisitorKey } from '@/lib/site-visitor';

const noContent = () => new Response(null, { status: 204 });

// Anonymous traffic beacons from the public pages. No session and no cookies: the visitor is
// a daily one-way key made here from the address and browser, which are never stored. Do Not
// Track, Global Privacy Control, bots and headless browsers are dropped before anything else.
async function handlePOST(request: Request) {
  try {
    checkOrigin(request);
    const type = request.headers.get('content-type') || '';
    if (!type.startsWith('application/json') && !type.startsWith('text/plain'))
      throw new ApiError(415, 'Use JSON for this request.');
    const userAgent = request.headers.get('user-agent') || '';
    if (optedOut(request.headers) || isBot(userAgent)) return noContent();
    // Per address and per instance in memory (no database write), then one shared cap so a
    // flood across instances cannot fill the table.
    localRateLimit(clientAddressKey(request.headers), 'site-events', SITE_EVENT_LIMITS.perAddress);
    localRateLimit('all', 'site-events', SITE_EVENT_LIMITS.perInstance);
    await rateLimit('anonymous-all', 'site-events', SITE_EVENT_LIMITS.shared);
    const body = await readBoundedBody(request, SITE_EVENT_MAX_BYTES);
    if ('tooLarge' in body) throw new ApiError(413, 'This request is too large.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(body.text);
    } catch {
      throw new ApiError(400, 'Invalid JSON.');
    }
    const batch = siteBatchSchema.parse(parsed);
    const studioId = await landingStudioId();
    if (!studioId) return noContent();
    const now = new Date();
    const visitor = dailyVisitorKey(
      process.env.BETTER_AUTH_SECRET || 'geez-squad-site-visitor',
      studioClock(now).day,
      studioId,
      clientAddress(request.headers),
      userAgent,
    );
    await recordSiteBatch({
      studioId,
      visitor,
      batch,
      ownHost: request.headers.get('host') || new URL(request.url).host,
      country: request.headers.get('x-vercel-ip-country') || '',
      now,
    });
    return noContent();
  } catch (error) {
    return safeError(error);
  }
}

export const POST = loggedRoute('/api/site-events', handlePOST);
