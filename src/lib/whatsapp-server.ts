import 'server-only';
import { randomInt } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { db } from './db';
import { errorContext, logEvent } from './logger';
import { fixedWindow } from './rate-window';
import { requestContext } from './request-log';
import { ApiError } from './security';
import {
  buildSessionReminderTemplatePayload,
  buildVerifyTemplatePayload,
  getWhatsAppPolicy,
  type MetaTemplatePayload,
  type WhatsAppSessionReminderInput,
} from './whatsapp';

const REQUEST_TIMEOUT_MS = 10_000;

export function whatsAppConfigured(env: Record<string, string | undefined> = process.env): boolean {
  try {
    return getWhatsAppPolicy(env).deliveryEnabled;
  } catch {
    return false;
  }
}

export function whatsAppRemindersEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  try {
    return getWhatsAppPolicy(env).remindersEnabled;
  } catch {
    return false;
  }
}

export function whatsAppCodeSecret(env: Record<string, string | undefined> = process.env): string {
  const secret = (env.WHATSAPP_CODE_SECRET || env.BETTER_AUTH_SECRET || '').trim();
  if (secret.length < 16)
    throw new ApiError(
      503,
      'WhatsApp verification is not configured on this server.',
      'WHATSAPP_SECRET_MISSING',
    );
  return secret;
}

export function generateWhatsAppOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

/**
 * Shared fixed-window counter backed by `RateLimit` so multi-minute and daily WhatsApp caps
 * hold across server instances on both SQLite and PostgreSQL.
 */
export async function consumeWhatsAppWindowLimit(
  scope: string,
  subject: string,
  windowMs: number,
  max: number,
  now = Date.now(),
  store: Pick<Prisma.TransactionClient, 'rateLimit'> = db,
): Promise<{ allowed: boolean; count: number; remaining: number }> {
  const { bucket } = fixedWindow(now, windowMs);
  const key = `wa:${scope}:${subject}:${bucket}`;
  const row = await store.rateLimit.upsert({
    where: { key },
    create: { key, count: 1, lastRequest: BigInt(now) },
    update: { count: { increment: 1 }, lastRequest: BigInt(now) },
  });
  return {
    allowed: row.count <= max,
    count: row.count,
    remaining: Math.max(0, max - row.count),
  };
}

/**
 * Sends a pre-approved Meta WhatsApp Business Cloud API template message.
 * Refuses to make any network call unless `WHATSAPP_DELIVERY=cloud` with credentials.
 */
export async function sendWhatsAppTemplateMessage(
  payload: MetaTemplatePayload,
  action: string,
  env: Record<string, string | undefined> = process.env,
): Promise<{ messageId: string | null }> {
  const policy = getWhatsAppPolicy(env);
  const accessToken = env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  if (!policy.deliveryEnabled || !accessToken)
    throw new ApiError(503, 'WhatsApp delivery is disabled on this server.', 'WHATSAPP_DISABLED');
  const started = performance.now();
  const endpoint = `https://graph.facebook.com/${policy.apiVersion}/${policy.phoneNumberId}/messages`;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: 'no-store',
    });
    if (!response.ok) {
      logEvent('error', 'whatsapp_delivery_failed', {
        ...requestContext.getStore(),
        provider: 'whatsapp_cloud',
        action,
        status: response.status,
        durationMs: Math.round(performance.now() - started),
      });
      throw new ApiError(
        502,
        'WhatsApp could not deliver this message right now. Please try again shortly.',
        'WHATSAPP_DELIVERY_FAILED',
      );
    }
    const body = (await response.json().catch(() => null)) as {
      messages?: Array<{ id?: unknown }>;
    } | null;
    const messageId = typeof body?.messages?.[0]?.id === 'string' ? body.messages[0].id : null;
    logEvent('info', 'whatsapp_sent', {
      ...requestContext.getStore(),
      provider: 'whatsapp_cloud',
      action,
      status: response.status,
      durationMs: Math.round(performance.now() - started),
    });
    return { messageId };
  } catch (error) {
    if (error instanceof ApiError) throw error;
    logEvent('error', 'whatsapp_delivery_failed', {
      ...requestContext.getStore(),
      provider: 'whatsapp_cloud',
      action,
      durationMs: Math.round(performance.now() - started),
      ...errorContext(error),
    });
    throw new ApiError(
      502,
      'WhatsApp could not deliver this message right now. Please try again shortly.',
      'WHATSAPP_DELIVERY_FAILED',
    );
  }
}

export async function sendWhatsAppVerificationCode(
  phone: string,
  code: string,
  env: Record<string, string | undefined> = process.env,
) {
  const policy = getWhatsAppPolicy(env);
  const payload = buildVerifyTemplatePayload({
    phone,
    code,
    templateName: policy.templates.verify,
    languageCode: policy.templates.language,
    includeCopyButton: policy.templates.verifyCopyButton,
  });
  return sendWhatsAppTemplateMessage(payload, 'verify_code', env);
}

export async function sendWhatsAppSessionReminder(
  input: Omit<WhatsAppSessionReminderInput, 'templates'>,
  env: Record<string, string | undefined> = process.env,
) {
  const policy = getWhatsAppPolicy(env);
  if (!policy.remindersEnabled)
    throw new ApiError(
      503,
      'WhatsApp session reminders are disabled on this server.',
      'WHATSAPP_REMINDERS_DISABLED',
    );
  const payload = buildSessionReminderTemplatePayload({
    ...input,
    templates: policy.templates,
  });
  return sendWhatsAppTemplateMessage(payload, `reminder_${input.kind}`, env);
}
