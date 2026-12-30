import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { localRateLimit, requireUser, safeError } from '@/lib/security';
import { listCalendarConnections } from '@/lib/calendar-sync-server';

async function handleGET() {
  try {
    const user = await requireUser();
    localRateLimit(user.id, 'calendar-connections', 60);
    const result = await listCalendarConnections(user.id);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/calendar/connections', handleGET);
