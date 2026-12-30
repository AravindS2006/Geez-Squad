import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { appleIcsActionSchema } from '@/lib/calendar-sync';
import { manageAppleIcsFeed } from '@/lib/calendar-sync-server';

async function handlePOST(request: Request) {
  try {
    const user = await requireUser();
    const input = appleIcsActionSchema.parse(await readJson(request));
    await rateLimit(user.id, 'calendar-ics-manage', 15);
    const result = await manageAppleIcsFeed({
      userId: user.id,
      action: input.action,
      requestUrl: request.url,
      timeZone: input.timeZone,
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

export const POST = loggedRoute('/api/calendar/ics', handlePOST);
