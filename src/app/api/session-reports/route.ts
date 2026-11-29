import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { loadSessionReport } from '@/lib/report-server';
import { sessionReportEmail } from '@/lib/report-email';
import { sendMail } from '@/lib/mail';
import { getEmailPolicy } from '@/lib/email-policy.mjs';
import { siteOrigin } from '@/lib/site';

const id = z.string().min(1).max(100);
const querySchema = z.object({ classId: id, userId: id });
const emailSchema = z.object({
  action: z.literal('email'),
  classId: id,
  userId: id,
  note: z.string().trim().max(600).optional(),
});

/** One trainee's report for one session: the trainee, or the class's host coach or an admin. */
async function get(request: Request) {
  try {
    const actor = await requireUser();
    const params = new URL(request.url).searchParams;
    const { classId, userId } = querySchema.parse({
      classId: params.get('classId'),
      userId: params.get('userId'),
    });
    const loaded = await db.$transaction((tx) => loadSessionReport(tx, actor.id, classId, userId));
    return NextResponse.json(
      {
        report: loaded.report,
        studioName: loaded.studioName,
        canShare: loaded.canManage && actor.id !== userId,
        phone: loaded.traineePhone,
        emailEnabled: getEmailPolicy(process.env).deliveryEnabled,
        customExercises: loaded.customExercises,
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (e) {
    return safeError(e);
  }
}

/** Email the report to the trainee. Managers of the class only. */
async function post(request: Request) {
  try {
    const actor = await requireUser();
    const data = emailSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'session-report-email', 20);
    if (!getEmailPolicy(process.env).deliveryEnabled)
      throw new ApiError(503, 'Email delivery is not configured. Share the report on WhatsApp.');
    const loaded = await db.$transaction(async (tx) => {
      const result = await loadSessionReport(tx, actor.id, data.classId, data.userId);
      if (!result.canManage || actor.id === data.userId)
        throw new ApiError(404, 'This report is unavailable.');
      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          targetId: data.userId,
          action: 'sessionReport.email',
          detailsJson: { classId: data.classId, note: Boolean(data.note) },
        },
      });
      return result;
    });
    await sendMail(
      loaded.traineeEmail,
      sessionReportEmail(loaded.report, {
        appUrl: siteOrigin(),
        note: data.note,
        studioName: loaded.studioName,
        custom: loaded.customExercises,
      }),
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return safeError(e);
  }
}

export const GET = loggedRoute('/api/session-reports', get);
export const POST = loggedRoute('/api/session-reports', post);
