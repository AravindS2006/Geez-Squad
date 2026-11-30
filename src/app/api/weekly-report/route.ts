import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { studioAccess } from '@/lib/studio-access';
import { loadWeeklyReport } from '@/lib/report-server';
import { weeklyReportEmail } from '@/lib/report-email';
import { sendMail } from '@/lib/mail';
import { getEmailPolicy } from '@/lib/email-policy.mjs';
import { siteOrigin } from '@/lib/site';

const id = z.string().min(1).max(100);
const emailSchema = z.object({ action: z.literal('email'), userId: id.optional() });
const STAFF_ONLY = 'Progress reports are emailed by your coach or the studio.';

/** The trainee's own weekly report, or an assigned trainee's for their coach (or an admin). */
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const userId = id.parse(new URL(request.url).searchParams.get('userId') || actor.id);
    const loaded = await db.$transaction(async (tx) => {
      const access = await studioAccess(actor.id, undefined, tx);
      return loadWeeklyReport(tx, actor.id, userId, access?.studio ?? null);
    });
    return NextResponse.json(
      {
        report: loaded.report,
        studioName: loaded.studioName,
        emailEnabled: getEmailPolicy(process.env).deliveryEnabled,
        customExercises: loaded.customExercises,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    return safeError(e);
  }
}

/**
 * Email the weekly report to a trainee. Only their primary coach or a studio admin may send
 * it (studio's request); a trainee cannot email their own report.
 */
async function post(request: Request) {
  try {
    const actor = await requireUser();
    const data = emailSchema.parse(await readJson(request));
    const userId = data.userId ?? actor.id;
    if (userId === actor.id) throw new ApiError(403, STAFF_ONLY);
    await rateLimit(actor.id, 'weekly-report-email', 10);
    if (!getEmailPolicy(process.env).deliveryEnabled)
      throw new ApiError(503, 'Email delivery is not configured for this studio yet.');
    const loaded = await db.$transaction(async (tx) => {
      const access = await studioAccess(actor.id, undefined, tx);
      const result = await loadWeeklyReport(tx, actor.id, userId, access?.studio ?? null);
      await tx.auditEvent.create({
        data: { actorId: actor.id, targetId: userId, action: 'weeklyReport.email' },
      });
      return result;
    });
    await sendMail(
      loaded.traineeEmail,
      weeklyReportEmail(loaded.report, {
        appUrl: siteOrigin(),
        studioName: loaded.studioName,
        custom: loaded.customExercises,
      }),
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/weekly-report', get);
export const POST = loggedRoute('/api/weekly-report', post);
