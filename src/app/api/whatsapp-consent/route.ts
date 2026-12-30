import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { loggedRoute } from '@/lib/request-log';
import {
  ApiError,
  checkOrigin,
  localRateLimit,
  rateLimit,
  readJson,
  requireUser,
  safeError,
} from '@/lib/security';
import {
  WHATSAPP_CODE_TTL_MS,
  WHATSAPP_DAY_MS,
  WHATSAPP_PHONE_SEND_LIMIT_PER_DAY,
  WHATSAPP_SEND_LIMIT_PER_DAY,
  WHATSAPP_SEND_LIMIT_PER_WINDOW,
  WHATSAPP_SEND_WINDOW_MS,
  WHATSAPP_VERIFY_MAX_ATTEMPTS,
  WHATSAPP_VERIFY_WINDOW_MS,
  getWhatsAppPolicy,
  hashPhoneForLimit,
  hashVerificationCode,
  maskWhatsAppPhone,
  verifyCodeHash,
  whatsAppActionSchema,
  type WhatsAppConsentStatus,
} from '@/lib/whatsapp';
import {
  consumeWhatsAppWindowLimit,
  generateWhatsAppOtpCode,
  sendWhatsAppVerificationCode,
  whatsAppCodeSecret,
} from '@/lib/whatsapp-server';

function readPolicySafe() {
  try {
    return getWhatsAppPolicy();
  } catch {
    return null;
  }
}

function formatConsent(
  row: {
    phone: string;
    verifiedAt: Date | null;
    codeHash: string | null;
    expiresAt: Date | null;
  } | null,
  now = Date.now(),
): WhatsAppConsentStatus['consent'] {
  if (!row) return null;
  const pendingVerification = Boolean(
    !row.verifiedAt && row.codeHash && row.expiresAt && row.expiresAt.getTime() > now,
  );
  return {
    maskedPhone: maskWhatsAppPhone(row.phone),
    verified: Boolean(row.verifiedAt),
    verifiedAt: row.verifiedAt ? row.verifiedAt.toISOString() : null,
    pendingVerification,
    expiresAt: pendingVerification && row.expiresAt ? row.expiresAt.toISOString() : null,
  };
}

async function handleGET() {
  try {
    const user = await requireUser();
    localRateLimit(user.id, 'whatsapp-consent-read', 60);
    const policy = readPolicySafe();
    const row = await db.whatsAppConsent.findUnique({
      where: { userId: user.id },
      select: { phone: true, verifiedAt: true, codeHash: true, expiresAt: true },
    });
    const payload: WhatsAppConsentStatus = {
      available: Boolean(policy?.deliveryEnabled),
      remindersEnabled: Boolean(policy?.remindersEnabled),
      templateLanguage: policy?.templates.language ?? 'en',
      consent: formatConsent(row),
    };
    return NextResponse.json(payload, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    return safeError(error);
  }
}

async function handlePOST(request: Request) {
  try {
    const user = await requireUser();
    const input = whatsAppActionSchema.parse(await readJson(request));
    await rateLimit(user.id, 'whatsapp-consent', 20);

    if (input.action === 'opt_out') {
      const removed = await db.$transaction(async (tx) => {
        const deleted = await tx.whatsAppConsent.deleteMany({ where: { userId: user.id } });
        if (deleted.count > 0) {
          await tx.auditEvent.create({
            data: { actorId: user.id, targetId: user.id, action: 'whatsapp.opted_out' },
          });
        }
        return deleted.count;
      });
      return NextResponse.json(
        { ok: true, removed: removed > 0, consent: null },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    if (input.action === 'request_code') {
      const policy = readPolicySafe();
      if (!policy?.deliveryEnabled)
        throw new ApiError(
          503,
          'WhatsApp reminders are currently disabled on this server.',
          'WHATSAPP_DISABLED',
        );
      const secret = whatsAppCodeSecret();
      const now = Date.now();
      const phoneKey = hashPhoneForLimit(secret, input.phone);

      const userWindow = await consumeWhatsAppWindowLimit(
        'send15m',
        user.id,
        WHATSAPP_SEND_WINDOW_MS,
        WHATSAPP_SEND_LIMIT_PER_WINDOW,
        now,
      );
      if (!userWindow.allowed)
        throw new ApiError(
          429,
          'You have requested too many codes. Please wait 15 minutes and try again.',
          'WHATSAPP_RATE_LIMITED',
        );
      const userDay = await consumeWhatsAppWindowLimit(
        'send24h',
        user.id,
        WHATSAPP_DAY_MS,
        WHATSAPP_SEND_LIMIT_PER_DAY,
        now,
      );
      if (!userDay.allowed)
        throw new ApiError(
          429,
          'Daily verification code limit reached. Please try again tomorrow.',
          'WHATSAPP_RATE_LIMITED',
        );
      const phoneDay = await consumeWhatsAppWindowLimit(
        'phone24h',
        phoneKey,
        WHATSAPP_DAY_MS,
        WHATSAPP_PHONE_SEND_LIMIT_PER_DAY,
        now,
      );
      if (!phoneDay.allowed)
        throw new ApiError(
          429,
          'Too many verification codes were sent to this number today. Please try again tomorrow.',
          'WHATSAPP_RATE_LIMITED',
        );

      const code = generateWhatsAppOtpCode();
      const codeHash = hashVerificationCode(secret, user.id, input.phone, code);
      const expiresAt = new Date(now + WHATSAPP_CODE_TTL_MS);

      // Deliver before overwriting any existing consent so a provider outage keeps prior state.
      await sendWhatsAppVerificationCode(input.phone, code);

      const saved = await db.$transaction(async (tx) => {
        const record = await tx.whatsAppConsent.upsert({
          where: { userId: user.id },
          create: {
            userId: user.id,
            phone: input.phone,
            verifiedAt: null,
            codeHash,
            expiresAt,
          },
          update: {
            phone: input.phone,
            verifiedAt: null,
            codeHash,
            expiresAt,
          },
          select: { phone: true, verifiedAt: true, codeHash: true, expiresAt: true },
        });
        await tx.auditEvent.create({
          data: { actorId: user.id, targetId: user.id, action: 'whatsapp.code_requested' },
        });
        return record;
      });

      return NextResponse.json(
        {
          ok: true,
          consent: formatConsent(saved, now),
        },
        { headers: { 'Cache-Control': 'private, no-store' } },
      );
    }

    // action === 'verify'
    const secret = whatsAppCodeSecret();
    const now = Date.now();
    const attempt = await consumeWhatsAppWindowLimit(
      'verify15m',
      user.id,
      WHATSAPP_VERIFY_WINDOW_MS,
      WHATSAPP_VERIFY_MAX_ATTEMPTS,
      now,
    );
    if (!attempt.allowed) {
      await db.whatsAppConsent.updateMany({
        where: { userId: user.id, verifiedAt: null },
        data: { codeHash: null, expiresAt: null },
      });
      throw new ApiError(
        429,
        'Too many incorrect attempts. Request a new verification code in 15 minutes.',
        'WHATSAPP_RATE_LIMITED',
      );
    }

    const outcome = await db.$transaction(async (tx) => {
      const row = await tx.whatsAppConsent.findUnique({
        where: { userId: user.id },
        select: { phone: true, verifiedAt: true, codeHash: true, expiresAt: true },
      });
      if (!row) return { status: 'missing' as const };
      if (row.verifiedAt) return { status: 'already_verified' as const, row };
      if (!row.codeHash || !row.expiresAt) return { status: 'no_code' as const };
      if (row.expiresAt.getTime() <= now) {
        await tx.whatsAppConsent.update({
          where: { userId: user.id },
          data: { codeHash: null, expiresAt: null },
        });
        return { status: 'expired' as const };
      }
      if (!verifyCodeHash(row.codeHash, secret, user.id, row.phone, input.code)) {
        if (attempt.remaining === 0) {
          await tx.whatsAppConsent.update({
            where: { userId: user.id },
            data: { codeHash: null, expiresAt: null },
          });
        }
        return { status: 'invalid' as const };
      }
      const updated = await tx.whatsAppConsent.update({
        where: { userId: user.id },
        data: { verifiedAt: new Date(now), codeHash: null, expiresAt: null },
        select: { phone: true, verifiedAt: true, codeHash: true, expiresAt: true },
      });
      await tx.auditEvent.create({
        data: { actorId: user.id, targetId: user.id, action: 'whatsapp.verified' },
      });
      return { status: 'verified' as const, row: updated };
    });

    if (outcome.status === 'missing')
      throw new ApiError(404, 'Add a WhatsApp number first to request a code.');
    if (outcome.status === 'no_code')
      throw new ApiError(400, 'Request a new verification code first.');
    if (outcome.status === 'expired')
      throw new ApiError(400, 'That verification code expired. Request a new one.');
    if (outcome.status === 'invalid')
      throw new ApiError(
        400,
        'That code did not match. Check your WhatsApp message and try again.',
      );

    return NextResponse.json(
      { ok: true, consent: formatConsent(outcome.row, now) },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return safeError(error);
  }
}

async function handleDELETE(request: Request) {
  try {
    checkOrigin(request);
    const user = await requireUser();
    await rateLimit(user.id, 'whatsapp-consent', 20);
    await db.$transaction(async (tx) => {
      const deleted = await tx.whatsAppConsent.deleteMany({ where: { userId: user.id } });
      if (deleted.count > 0) {
        await tx.auditEvent.create({
          data: { actorId: user.id, targetId: user.id, action: 'whatsapp.opted_out' },
        });
      }
    });
    return NextResponse.json(
      { ok: true, consent: null },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return safeError(error);
  }
}

export const GET = loggedRoute('/api/whatsapp-consent', handleGET);
export const POST = loggedRoute('/api/whatsapp-consent', handlePOST);
export const DELETE = loggedRoute('/api/whatsapp-consent', handleDELETE);
