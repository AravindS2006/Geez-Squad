import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loggedRoute } from '@/lib/request-log';
import { localRateLimit, requireUser, safeError } from '@/lib/security';
import { isValidDateKey, isValidTimeZone } from '@/lib/calendar';
import { STUDIO_ZONE } from '@/lib/studio-time';
import { readCalendarAgenda } from '@/lib/calendar-server';

const querySchema = z.object({
  week: z.string().refine(isValidDateKey, 'Choose a valid week date (YYYY-MM-DD).').optional(),
  tz: z.string().refine(isValidTimeZone, 'Choose a valid time zone.').optional(),
  kind: z.enum(['all', 'online', 'physical']).default('all'),
  scope: z.enum(['week', 'upcoming']).default('week'),
});

async function handleGET(request: Request) {
  try {
    const user = await requireUser();
    localRateLimit(user.id, 'calendar', 60);
    const params = new URL(request.url).searchParams;
    const parsed = querySchema.parse({
      week: params.get('week') ?? undefined,
      tz: params.get('tz') ?? undefined,
      kind: params.get('kind') ?? undefined,
      scope: params.get('scope') ?? undefined,
    });
    const agenda = await readCalendarAgenda(user.id, {
      week: parsed.week,
      timeZone: parsed.tz ?? STUDIO_ZONE,
      kind: parsed.kind,
      scope: parsed.scope,
    });
    return NextResponse.json(agenda, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/calendar', handleGET);
