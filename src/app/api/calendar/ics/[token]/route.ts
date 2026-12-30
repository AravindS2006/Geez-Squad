import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loggedRoute } from '@/lib/request-log';
import { isValidTimeZone } from '@/lib/calendar';
import { parseIcsFeedToken } from '@/lib/calendar-sync';
import { renderAppleIcsSubscription } from '@/lib/calendar-sync-server';
import { localRateLimit, safeError } from '@/lib/security';

const tzSchema = z.string().refine(isValidTimeZone, 'Invalid time zone.').optional();

function notFoundResponse() {
  return new NextResponse('Not found.', {
    status: 404,
    headers: {
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': 'text/plain; charset=utf-8',
    },
  });
}

async function handleGET(request: Request, context: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await context.params;
    const clientIp =
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim().slice(0, 64) || 'anonymous';
    localRateLimit(clientIp, 'calendar-ics-public', 60);
    const parsedToken = parseIcsFeedToken(token);
    if (!parsedToken) return notFoundResponse();
    localRateLimit(parsedToken.connectionId, 'calendar-ics-feed-local', 30);

    const tzRaw = new URL(request.url).searchParams.get('tz') ?? undefined;
    const tzParsed = tzSchema.safeParse(tzRaw);
    const overrideTimeZone = tzParsed.success ? tzParsed.data : undefined;

    const { body } = await renderAppleIcsSubscription({
      rawToken: token,
      requestUrl: request.url,
      overrideTimeZone,
    });

    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="geez-squad-schedule.ics"',
        'Cache-Control': 'private, max-age=300',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
      },
    });
  } catch (error) {
    if (
      error &&
      typeof error === 'object' &&
      'status' in error &&
      (error as { status: number }).status === 404
    ) {
      return notFoundResponse();
    }
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/calendar/ics/[token]', handleGET);
