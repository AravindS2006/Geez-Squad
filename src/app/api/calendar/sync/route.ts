import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { calendarSyncRequestSchema } from '@/lib/calendar-sync';
import { runCalendarSync } from '@/lib/calendar-sync-server';

async function handlePOST(request: Request) {
  try {
    const user = await requireUser();
    const input = calendarSyncRequestSchema.parse(await readJson(request));
    await rateLimit(user.id, 'calendar-sync', 10);
    const summary = await runCalendarSync({
      userId: user.id,
      provider: input.provider,
      requestUrl: request.url,
      timeZone: input.timeZone,
      conflictKey: input.conflictKey,
      resolution: input.resolution,
    });
    return NextResponse.json(summary, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

export const POST = loggedRoute('/api/calendar/sync', handlePOST);
