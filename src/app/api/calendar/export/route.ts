import { NextResponse } from 'next/server';
import { z } from 'zod';
import { loggedRoute } from '@/lib/request-log';
import { rateLimit, requireUser, safeError } from '@/lib/security';
import { siteOrigin } from '@/lib/site';
import { STUDIO_ZONE } from '@/lib/studio-time';
import {
  buildCalendarIcs,
  calendarExportFilename,
  isValidDateKey,
  isValidTimeZone,
  parseEventKey,
} from '@/lib/calendar';
import { readAuthorizedCalendarEvent, readCalendarAgenda } from '@/lib/calendar-server';

const querySchema = z.object({
  week: z.string().refine(isValidDateKey, 'Choose a valid week date (YYYY-MM-DD).').optional(),
  tz: z.string().refine(isValidTimeZone, 'Choose a valid time zone.').optional(),
  kind: z.enum(['all', 'online', 'physical']).default('all'),
  scope: z.enum(['week', 'upcoming']).default('week'),
  event: z
    .string()
    .refine((value) => parseEventKey(value) !== null, 'Choose a valid calendar event.')
    .optional(),
});

async function handleGET(request: Request) {
  try {
    const user = await requireUser();
    await rateLimit(user.id, 'calendar-export', 20);
    const params = new URL(request.url).searchParams;
    const parsed = querySchema.parse({
      week: params.get('week') ?? undefined,
      tz: params.get('tz') ?? undefined,
      kind: params.get('kind') ?? undefined,
      scope: params.get('scope') ?? undefined,
      event: params.get('event') ?? undefined,
    });
    const timeZone = parsed.tz ?? STUDIO_ZONE;
    const appOrigin = siteOrigin();

    if (parsed.event) {
      const event = await readAuthorizedCalendarEvent(user.id, parsed.event);
      const body = buildCalendarIcs([event], {
        calendarName: `Geez Squad: ${event.title}`,
        timeZone,
        appOrigin,
      });
      const filename = calendarExportFilename('event', event.title);
      return new NextResponse(body, {
        status: 200,
        headers: {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': `attachment; filename="${filename}"`,
          'Cache-Control': 'private, no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const agenda = await readCalendarAgenda(user.id, {
      week: parsed.week,
      timeZone,
      kind: parsed.kind,
      scope: parsed.scope,
    });
    const body = buildCalendarIcs(agenda.events, {
      calendarName:
        parsed.scope === 'upcoming'
          ? 'Geez Squad upcoming schedule'
          : `Geez Squad (${agenda.weekStart})`,
      timeZone,
      appOrigin,
    });
    const filename = calendarExportFilename(
      parsed.scope,
      parsed.scope === 'upcoming' ? agenda.weekStart : `${agenda.weekStart}`,
    );
    return new NextResponse(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/calendar/export', handleGET);
