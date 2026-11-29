import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { safeError } from '@/lib/security';
import { loadWeeklyReport } from '@/lib/report-server';
import { weeklyReportEmail } from '@/lib/report-email';
import { sendMail } from '@/lib/mail';
import { getEmailPolicy } from '@/lib/email-policy.mjs';
import { siteOrigin } from '@/lib/site';
import { errorContext, logEvent } from '@/lib/logger';

export const maxDuration = 60;
const BATCH = 100;

/**
 * Weekly progress emails (Vercel cron, Monday morning IST). Off unless
 * WEEKLY_REPORT_EMAILS=on and email delivery is configured. Each trainee who saved a set
 * in the last seven days gets their own report; one failure never stops the batch.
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
    if (process.env.WEEKLY_REPORT_EMAILS !== 'on' || !getEmailPolicy(process.env).deliveryEnabled)
      return NextResponse.json({ ok: true, sent: 0, skipped: 'disabled' });
    const since = new Date(Date.now() - 7 * 86400000);
    const active = await db.workoutSet.findMany({
      where: { startedAt: { gte: since } },
      distinct: ['userId'],
      select: { userId: true },
      take: BATCH,
    });
    let sent = 0;
    for (const { userId } of active) {
      try {
        const membership = await db.membership.findFirst({
          where: { userId, studio: { status: 'active' } },
          include: { studio: { select: { id: true, name: true } } },
          orderBy: { createdAt: 'asc' },
        });
        const loaded = await db.$transaction((tx) =>
          loadWeeklyReport(tx, userId, userId, membership?.studio ?? null),
        );
        await sendMail(
          loaded.traineeEmail,
          weeklyReportEmail(loaded.report, {
            appUrl: siteOrigin(),
            studioName: loaded.studioName,
            custom: loaded.customExercises,
          }),
        );
        sent++;
      } catch (error) {
        logEvent('error', 'weekly_report_failed', { ...errorContext(error) });
      }
    }
    return NextResponse.json({ ok: true, sent });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/weekly-report/cron', handleGET);
