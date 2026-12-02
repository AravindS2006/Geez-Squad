import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { loggedRoute } from '@/lib/request-log';
import { safeError } from '@/lib/security';
import { sendDueSessionReminders } from '@/lib/session-reminder-sender';

export const maxDuration = 60;

/**
 * Live-session emails (booked, the day before, about an hour before), called with
 * `Authorization: Bearer <CRON_SECRET>` by .github/workflows/session-reminders.yml (every 15
 * minutes, when GitHub runs it) and by the daily Vercel cron in vercel.json as a fallback.
 * Scheduling or editing a session also sends its due email straight away (command route).
 * Off unless SESSION_REMINDER_EMAILS=on and email delivery is configured. The sending rules
 * live in `src/lib/session-reminder-sender.ts`.
 */
async function handleGET(request: Request) {
  try {
    const expected = `Bearer ${process.env.CRON_SECRET || ''}`;
    const supplied = request.headers.get('authorization') || '';
    if (
      !process.env.CRON_SECRET ||
      Buffer.byteLength(supplied) !== Buffer.byteLength(expected) ||
      !timingSafeEqual(Buffer.from(supplied), Buffer.from(expected))
    )
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ ok: true, ...(await sendDueSessionReminders()) });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/session-reminders/cron', handleGET);
