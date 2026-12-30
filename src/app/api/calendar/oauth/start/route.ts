import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { oauthStartSchema } from '@/lib/calendar-sync';
import { createOAuthStartHandshake } from '@/lib/calendar-sync-server';

async function handlePOST(request: Request) {
  try {
    const user = await requireUser();
    const input = oauthStartSchema.parse(await readJson(request));
    await rateLimit(user.id, 'calendar-oauth-start', 15);
    const { authorizeUrl, setCookie } = createOAuthStartHandshake({
      userId: user.id,
      provider: input.provider,
      requestUrl: request.url,
      timeZone: input.timeZone,
    });
    await db.auditEvent.create({
      data: {
        actorId: user.id,
        targetId: user.id,
        action: `calendar.${input.provider}.oauthStarted`,
      },
    });
    return NextResponse.json(
      { authorizeUrl },
      {
        status: 200,
        headers: {
          'Cache-Control': 'private, no-store',
          'Set-Cookie': setCookie,
        },
      },
    );
  } catch (error) {
    return safeError(error);
  }
}

export const POST = loggedRoute('/api/calendar/oauth/start', handlePOST);
