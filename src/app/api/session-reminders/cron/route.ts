import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { safeError } from '@/lib/security';
import { sendMail } from '@/lib/mail';
import { getEmailPolicy } from '@/lib/email-policy.mjs';
import { siteOrigin } from '@/lib/site';
import { errorContext, logEvent } from '@/lib/logger';
import { participation } from '@/lib/member-access';
import { studioToday } from '@/lib/studio-operations';
import {
  dueReminder,
  LOOKAHEAD_MS,
  sessionReminderEmail,
  type ReminderKind,
} from '@/lib/session-reminders';

export const maxDuration = 60;
const BATCH = 300;
/** Stop starting new pages after this long, so a run always finishes inside maxDuration. */
const TIME_BUDGET_MS = 40_000;

const isUniqueViolation = (error: unknown) =>
  typeof error === 'object' && error !== null && (error as { code?: unknown }).code === 'P2002';

/**
 * Live-session emails (booked, the day before, about an hour before), called every 15 minutes
 * by .github/workflows/session-reminders.yml with `Authorization: Bearer <CRON_SECRET>`. Off
 * unless SESSION_REMINDER_EMAILS=on and email delivery is configured. Only enrolled trainees
 * with a verified email who may still take part (the same rule as joining: an active studio
 * member with a term covering the session day) get one, at their own address. Each email is claimed in SessionReminder before it is sent (the unique key stops a
 * second sender), and released again if delivery fails so the next run retries it.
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
    if (
      process.env.SESSION_REMINDER_EMAILS !== 'on' ||
      !getEmailPolicy(process.env).deliveryEnabled
    )
      return NextResponse.json({ ok: true, sent: 0, skipped: 'disabled' });
    const now = new Date();
    const started = Date.now();
    let sent = 0;
    for (let page = 0; Date.now() - started < TIME_BUDGET_MS; page++) {
      const enrollments = await db.enrollment.findMany({
        where: {
          user: { emailVerified: true },
          class: {
            status: 'scheduled',
            startsAt: { gt: now, lte: new Date(now.getTime() + LOOKAHEAD_MS) },
            studio: { status: 'active' },
          },
        },
        select: {
          id: true,
          userId: true,
          user: { select: { email: true, name: true } },
          class: {
            select: {
              studioId: true,
              hostId: true,
              title: true,
              startsAt: true,
              duration: true,
              studio: { select: { name: true } },
            },
          },
          reminders: { select: { kind: true, startsAt: true } },
        },
        // Soonest sessions first, so the most urgent reminders never wait behind later ones.
        orderBy: [{ class: { startsAt: 'asc' } }, { id: 'asc' }],
        skip: page * BATCH,
        take: BATCH,
      });
      const hostIds = [
        ...new Set(enrollments.flatMap((row) => (row.class.hostId ? [row.class.hostId] : []))),
      ];
      const hosts = new Map(
        (
          await db.user.findMany({
            where: { id: { in: hostIds } },
            select: { id: true, name: true },
          })
        ).map((row) => [row.id, row.name]),
      );
      for (const row of enrollments) {
        const start = row.class.startsAt;
        // Reminders for an earlier start time (before a reschedule) do not count.
        const already = row.reminders
          .filter((entry) => entry.startsAt.getTime() === start.getTime())
          .map((entry) => entry.kind as ReminderKind);
        const kind = dueReminder(start, now, already);
        if (!kind) continue;
        // A paused or archived member, or one without a term for that day, gets nothing.
        const eligible = await participation(row.class.studioId, row.userId, studioToday(start));
        if (!eligible.allowed) continue;
        let claimId: string;
        try {
          claimId = (
            await db.sessionReminder.create({
              data: { enrollmentId: row.id, kind, startsAt: start },
              select: { id: true },
            })
          ).id;
        } catch (error) {
          if (isUniqueViolation(error)) continue;
          throw error;
        }
        try {
          await sendMail(
            row.user.email,
            sessionReminderEmail({
              kind,
              traineeName: row.user.name,
              title: row.class.title,
              startsAt: start,
              durationMinutes: row.class.duration,
              coachName: row.class.hostId ? (hosts.get(row.class.hostId) ?? null) : null,
              studioName: row.class.studio.name,
              appUrl: siteOrigin(),
            }),
          );
          sent++;
        } catch (error) {
          await db.sessionReminder.deleteMany({ where: { id: claimId } }).catch(() => {});
          logEvent('error', 'session_reminder_failed', { kind, ...errorContext(error) });
        }
      }
      if (enrollments.length < BATCH) break;
    }
    return NextResponse.json({ ok: true, sent });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/session-reminders/cron', handleGET);
