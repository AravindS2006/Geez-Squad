import { NextResponse } from 'next/server';
import { z } from 'zod';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import { ApiError, rateLimit, readJson, requireUser, safeError } from '@/lib/security';
import { requireStudio, studioAccess } from '@/lib/studio-access';
import {
  REVIEW_DRAFT_CONSENT_VERSION,
  assertDeidentifiedPayload,
  buildDeidentifiedDraftPayload,
  buildDeterministicDraft,
  coachReviewDraftRequestSchema,
  type ReviewWindowDays,
} from '@/lib/coach-review';
import { coachAiStatus, generateDeidentifiedAiDraft } from '@/lib/coach-review-ai';
import { loadCoachReview, loadSingleClientReview } from '@/lib/coach-review-server';

const NO_STORE = { 'Cache-Control': 'private, no-store' };

const querySchema = z.object({
  days: z.coerce
    .number()
    .int()
    .refine((v): v is ReviewWindowDays => v === 7 || v === 14 || v === 30, {
      message: 'Choose a review window of 7, 14, or 30 days.',
    })
    .default(7),
  userId: z.string().trim().min(1).max(100).optional(),
});

async function get(request: Request) {
  try {
    const actor = await requireUser();
    const url = new URL(request.url);
    const parsed = querySchema.parse({
      days: url.searchParams.get('days') ?? 7,
      userId: url.searchParams.get('userId') || undefined,
    });
    await rateLimit(actor.id, 'coach-review-read', 60);

    const { review } = await db.$transaction(async (tx) => {
      const access = await studioAccess(actor.id, undefined, tx);
      if (!access?.coach) {
        throw new ApiError(403, 'An active studio coaching role is required.');
      }
      return loadCoachReview(tx, {
        actorId: actor.id,
        studioId: access.studio.id,
        admin: access.admin,
        windowDays: parsed.days,
        userId: parsed.userId,
      });
    });

    return NextResponse.json(
      {
        review,
        ai: coachAiStatus(),
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return safeError(error);
  }
}

async function post(request: Request) {
  try {
    const actor = await requireUser();
    const input = coachReviewDraftRequestSchema.parse(await readJson(request));
    await rateLimit(actor.id, 'coach-review-draft', 15);

    const aiStatus = coachAiStatus();
    if (input.mode === 'ai' && !aiStatus.configured) {
      throw new ApiError(
        503,
        'Optional AI drafting is not configured for this studio. Use the local evidence draft instead.',
        'COACH_AI_NOT_CONFIGURED',
      );
    }

    // Authorize, load scoped data, verify deidentification, and record audit inside DB tx.
    const prepared = await db.$transaction(async (tx) => {
      const access = await requireStudio(actor.id, 'coach', input.studioId, tx);
      const { client, forbiddenTokens } = await loadSingleClientReview(tx, {
        actorId: actor.id,
        studioId: access.studio.id,
        admin: access.admin,
        userId: input.userId,
        windowDays: input.windowDays,
      });
      const deidentified = buildDeidentifiedDraftPayload(client, {
        windowDays: input.windowDays,
        focus: input.focus,
      });
      try {
        assertDeidentifiedPayload(deidentified, forbiddenTokens);
      } catch {
        throw new ApiError(
          400,
          'This draft payload failed the deidentification safety check and was not sent.',
          'DEIDENTIFICATION_FAILED',
        );
      }

      await tx.auditEvent.create({
        data: {
          actorId: actor.id,
          targetId: input.userId,
          action: input.mode === 'ai' ? 'coachReview.aiDraft' : 'coachReview.draft',
          detailsJson: {
            studioId: access.studio.id,
            mode: input.mode,
            windowDays: input.windowDays,
            focus: input.focus,
            consentVersion: input.mode === 'ai' ? REVIEW_DRAFT_CONSENT_VERSION : null,
            deidentified: true,
            autoAssign: false,
          },
        },
      });

      return { client, deidentified, forbiddenTokens };
    });

    // External AI request runs outside the database transaction.
    const draft =
      input.mode === 'ai'
        ? await generateDeidentifiedAiDraft(prepared.deidentified, {
            forbiddenTokens: prepared.forbiddenTokens,
          })
        : buildDeterministicDraft(prepared.client, {
            windowDays: input.windowDays,
            focus: input.focus,
          });

    return NextResponse.json(
      {
        draft,
        deidentifiedPreview: prepared.deidentified,
        ai: aiStatus,
      },
      { headers: NO_STORE },
    );
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/coach-review', get);
export const POST = loggedRoute('/api/coach-review', post);
