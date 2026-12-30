import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { calendarDisconnectSchema } from '@/lib/calendar-sync';
import { disconnectCalendarProvider } from '@/lib/calendar-sync-server';

async function handlePOST(request: Request) {
  try {
    const user = await requireUser();
    const input = calendarDisconnectSchema.parse(await readJson(request));
    await rateLimit(user.id, 'calendar-disconnect', 15);
    const result = await disconnectCalendarProvider({
      userId: user.id,
      provider: input.provider,
    });
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

export const POST = loggedRoute('/api/calendar/disconnect', handlePOST);
