import { createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { sessionTimeLabel, type ReminderKind } from './session-reminders';

/**
 * Pure policy, validation, OTP hashing and Meta WhatsApp Business Cloud API template builders
 * for opt-in, verified live-session reminders. No database calls and no network calls here.
 *
 * Defaults are strictly disabled: no messages can be sent unless `WHATSAPP_DELIVERY=cloud`
 * with valid Meta Cloud API credentials, and session reminders additionally require
 * `WHATSAPP_SESSION_REMINDERS=on`.
 */

export const WHATSAPP_API_DEFAULT_VERSION = 'v21.0';
export const WHATSAPP_REMINDER_PREFIX = 'whatsapp:';
export const WHATSAPP_CODE_TTL_MS = 10 * 60_000;
export const WHATSAPP_SEND_WINDOW_MS = 15 * 60_000;
export const WHATSAPP_DAY_MS = 24 * 60 * 60_000;

/** Shared rate-limit caps (backed by the RateLimit table across server instances). */
export const WHATSAPP_SEND_LIMIT_PER_WINDOW = 3;
export const WHATSAPP_SEND_LIMIT_PER_DAY = 5;
export const WHATSAPP_PHONE_SEND_LIMIT_PER_DAY = 5;
export const WHATSAPP_VERIFY_MAX_ATTEMPTS = 5;
export const WHATSAPP_VERIFY_WINDOW_MS = 15 * 60_000;
export const WHATSAPP_REMINDER_DAILY_PER_USER = 6;

const TEMPLATE_NAME_RE = /^[a-z0-9_]{1,128}$/;
const TEMPLATE_LANG_RE = /^[a-z]{2}(?:_[A-Z]{2})?$/;
const API_VERSION_RE = /^v\d{1,3}\.\d{1,2}$/;
const PHONE_NUMBER_ID_RE = /^\d{5,32}$/;
const E164_RE = /^\+[1-9]\d{7,14}$/;
export const WHATSAPP_CODE_RE = /^\d{6}$/;

export type WhatsAppDeliveryMode = 'disabled' | 'cloud' | 'test';

export type WhatsAppTemplates = {
  verify: string;
  booked: string;
  day: string;
  hour: string;
  language: string;
  verifyCopyButton: boolean;
};

export type WhatsAppPolicy = {
  mode: WhatsAppDeliveryMode;
  configured: boolean;
  deliveryEnabled: boolean;
  remindersEnabled: boolean;
  apiVersion: string;
  phoneNumberId: string;
  templates: WhatsAppTemplates;
};

function readTemplateName(raw: string | undefined, fallback: string, key: string): string {
  const value = (raw ?? '').trim() || fallback;
  if (!TEMPLATE_NAME_RE.test(value))
    throw new Error(`${key} must match ${TEMPLATE_NAME_RE.source}.`);
  return value;
}

/** Shared by runtime delivery, status endpoint, and reminder sender. */
export function getWhatsAppPolicy(
  env: Record<string, string | undefined> = process.env,
): WhatsAppPolicy {
  const mode = (env.WHATSAPP_DELIVERY?.trim() || 'disabled') as WhatsAppDeliveryMode;
  if (mode !== 'disabled' && mode !== 'cloud' && mode !== 'test')
    throw new Error('WHATSAPP_DELIVERY must be disabled, cloud, or test.');

  const apiVersion = env.WHATSAPP_API_VERSION?.trim() || WHATSAPP_API_DEFAULT_VERSION;
  if (!API_VERSION_RE.test(apiVersion))
    throw new Error('WHATSAPP_API_VERSION must look like v21.0.');

  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '';
  const accessToken = env.WHATSAPP_ACCESS_TOKEN?.trim() || '';
  const configured =
    Boolean(accessToken) && accessToken.length >= 16 && PHONE_NUMBER_ID_RE.test(phoneNumberId);
  const deliveryEnabled = mode === 'cloud' && configured;
  const remindersEnabled = deliveryEnabled && env.WHATSAPP_SESSION_REMINDERS === 'on';

  const language = env.WHATSAPP_TEMPLATE_LANG?.trim() || 'en';
  if (!TEMPLATE_LANG_RE.test(language))
    throw new Error('WHATSAPP_TEMPLATE_LANG must be an ISO code like en or en_US.');

  return {
    mode,
    configured,
    deliveryEnabled,
    remindersEnabled,
    apiVersion,
    phoneNumberId,
    templates: {
      verify: readTemplateName(
        env.WHATSAPP_VERIFY_TEMPLATE,
        'geez_verify_code',
        'WHATSAPP_VERIFY_TEMPLATE',
      ),
      booked: readTemplateName(
        env.WHATSAPP_BOOKED_TEMPLATE,
        'geez_session_booked',
        'WHATSAPP_BOOKED_TEMPLATE',
      ),
      day: readTemplateName(
        env.WHATSAPP_DAY_TEMPLATE,
        'geez_session_day_reminder',
        'WHATSAPP_DAY_TEMPLATE',
      ),
      hour: readTemplateName(
        env.WHATSAPP_HOUR_TEMPLATE,
        'geez_session_hour_reminder',
        'WHATSAPP_HOUR_TEMPLATE',
      ),
      language,
      verifyCopyButton: env.WHATSAPP_VERIFY_COPY_BUTTON === 'on',
    },
  };
}

/**
 * Normalizes a user-entered WhatsApp phone number to strict E.164 format (`+919876543210`).
 * Returns `null` when the value is invalid.
 */
export function normalizeWhatsAppPhone(raw: string): string | null {
  const cleaned = raw.trim().replace(/[\s\-().]/g, '');
  if (!E164_RE.test(cleaned)) return null;
  return cleaned;
}

/** Meta Cloud API `to` field expects country code + digits without a leading `+`. */
export function toMetaRecipient(e164Phone: string): string {
  const normalized = normalizeWhatsAppPhone(e164Phone);
  if (!normalized) throw new Error('Invalid E.164 phone number.');
  return normalized.slice(1);
}

/** Masks an E.164 phone number for UI display without exposing the full number. */
export function maskWhatsAppPhone(e164Phone: string): string {
  const normalized = normalizeWhatsAppPhone(e164Phone) ?? e164Phone.trim();
  if (normalized.length <= 6) return '••••';
  const prefix = normalized.slice(0, Math.min(3, normalized.length - 4));
  const last4 = normalized.slice(-4);
  return `${prefix} •••• ${last4}`;
}

/** Keyed HMAC-SHA256 digest of a verification code bound to the user and phone number. */
export function hashVerificationCode(
  secret: string,
  userId: string,
  e164Phone: string,
  code: string,
): string {
  if (!secret || secret.length < 16)
    throw new Error('WhatsApp verification secret must be at least 16 characters.');
  return createHmac('sha256', secret)
    .update(`whatsapp-otp:v1:${userId}:${e164Phone}:${code}`)
    .digest('hex');
}

/** Constant-time verification of a 6-digit OTP against a stored HMAC digest. */
export function verifyCodeHash(
  expectedHash: string,
  secret: string,
  userId: string,
  e164Phone: string,
  code: string,
): boolean {
  if (!WHATSAPP_CODE_RE.test(code) || !/^[a-f0-9]{64}$/i.test(expectedHash)) return false;
  const computed = hashVerificationCode(secret, userId, e164Phone, code);
  const a = Buffer.from(computed, 'hex');
  const b = Buffer.from(expectedHash, 'hex');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** One-way HMAC fingerprint of a phone number for rate-limit keys (never stores raw phones). */
export function hashPhoneForLimit(secret: string, e164Phone: string): string {
  if (!secret || secret.length < 16)
    throw new Error('WhatsApp verification secret must be at least 16 characters.');
  return createHmac('sha256', secret)
    .update(`whatsapp-phone-limit:v1:${e164Phone}`)
    .digest('hex')
    .slice(0, 32);
}

export function whatsappReminderKind(
  kind: ReminderKind,
): `${typeof WHATSAPP_REMINDER_PREFIX}${ReminderKind}` {
  return `${WHATSAPP_REMINDER_PREFIX}${kind}`;
}

export function isWhatsAppReminderKind(kind: string): boolean {
  return kind.startsWith(WHATSAPP_REMINDER_PREFIX);
}

/** Extracts previously sent WhatsApp reminder kinds for a specific session start time. */
export function extractWhatsAppReminderKinds(
  entries: readonly { kind: string; startsAt: Date }[],
  startsAt: Date,
): ReminderKind[] {
  const result: ReminderKind[] = [];
  for (const entry of entries) {
    if (entry.startsAt.getTime() !== startsAt.getTime()) continue;
    if (!isWhatsAppReminderKind(entry.kind)) continue;
    const raw = entry.kind.slice(WHATSAPP_REMINDER_PREFIX.length);
    if (raw === 'booked' || raw === 'day' || raw === 'hour') result.push(raw);
  }
  return result;
}

/**
 * Meta Cloud API rejects template body parameters that contain newlines, tabs, or more than
 * four consecutive spaces. Strip control characters, collapse spaces and bound length.
 */
export function sanitizeTemplateParam(value: string, maxLen = 80): string {
  const cleaned = value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned) return '—';
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export type MetaTemplateComponent =
  | {
      type: 'body';
      parameters: Array<{ type: 'text'; text: string }>;
    }
  | {
      type: 'button';
      sub_type: 'url';
      index: '0';
      parameters: Array<{ type: 'text'; text: string }>;
    };

export type MetaTemplatePayload = {
  messaging_product: 'whatsapp';
  recipient_type: 'individual';
  to: string;
  type: 'template';
  template: {
    name: string;
    language: { code: string };
    components: MetaTemplateComponent[];
  };
};

/** Builds a Meta Cloud API payload for a 6-digit OTP verification template. */
export function buildVerifyTemplatePayload(input: {
  phone: string;
  code: string;
  templateName: string;
  languageCode: string;
  includeCopyButton?: boolean;
}): MetaTemplatePayload {
  if (!WHATSAPP_CODE_RE.test(input.code)) throw new Error('Verification code must be 6 digits.');
  const components: MetaTemplateComponent[] = [
    { type: 'body', parameters: [{ type: 'text', text: input.code }] },
  ];
  if (input.includeCopyButton) {
    components.push({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: input.code }],
    });
  }
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toMetaRecipient(input.phone),
    type: 'template',
    template: {
      name: input.templateName,
      language: { code: input.languageCode },
      components,
    },
  };
}

export type WhatsAppSessionReminderInput = {
  phone: string;
  kind: ReminderKind;
  traineeName: string | null;
  title: string;
  startsAt: Date;
  durationMinutes: number;
  coachName: string | null;
  studioName: string;
  templates: WhatsAppTemplates;
};

/**
 * Builds a Meta Cloud API utility template payload for a live-session reminder.
 * Body parameters in fixed order:
 *   {{1}} trainee first name (or "there")
 *   {{2}} session title
 *   {{3}} session date & time in IST
 *   {{4}} studio label (with coach when present)
 */
export function buildSessionReminderTemplatePayload(
  input: WhatsAppSessionReminderInput,
): MetaTemplatePayload {
  const firstName = (input.traineeName || '').trim().split(/\s+/)[0] || 'there';
  const when = sessionTimeLabel(input.startsAt, input.durationMinutes);
  const hostLabel = input.coachName
    ? `${input.studioName} (coach ${input.coachName})`
    : input.studioName;
  const templateName = input.templates[input.kind];
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to: toMetaRecipient(input.phone),
    type: 'template',
    template: {
      name: templateName,
      language: { code: input.templates.language },
      components: [
        {
          type: 'body',
          parameters: [
            { type: 'text', text: sanitizeTemplateParam(firstName, 40) },
            { type: 'text', text: sanitizeTemplateParam(input.title, 80) },
            { type: 'text', text: sanitizeTemplateParam(when, 80) },
            { type: 'text', text: sanitizeTemplateParam(hostLabel, 80) },
          ],
        },
      ],
    },
  };
}

export const whatsAppPhoneSchema = z
  .string()
  .trim()
  .min(8, 'Enter a valid WhatsApp number with country code (for example +919876543210).')
  .max(24, 'Enter a valid WhatsApp number with country code.')
  .transform((value) => normalizeWhatsAppPhone(value))
  .refine((value): value is string => value !== null, {
    message: 'Use international format with a leading +, for example +919876543210.',
  });

export const whatsAppActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('request_code'),
    phone: whatsAppPhoneSchema,
  }),
  z.object({
    action: z.literal('verify'),
    code: z.string().trim().regex(WHATSAPP_CODE_RE, 'Enter the 6-digit verification code.'),
  }),
  z.object({
    action: z.literal('opt_out'),
  }),
]);

export type WhatsAppAction = z.infer<typeof whatsAppActionSchema>;

export type WhatsAppConsentStatus = {
  available: boolean;
  remindersEnabled: boolean;
  templateLanguage: string;
  consent: {
    maskedPhone: string;
    verified: boolean;
    verifiedAt: string | null;
    pendingVerification: boolean;
    expiresAt: string | null;
  } | null;
};
