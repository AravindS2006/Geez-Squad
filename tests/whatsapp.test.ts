import { describe, expect, it } from 'vitest';
import {
  buildSessionReminderTemplatePayload,
  buildVerifyTemplatePayload,
  extractWhatsAppReminderKinds,
  getWhatsAppPolicy,
  hashPhoneForLimit,
  hashVerificationCode,
  maskWhatsAppPhone,
  normalizeWhatsAppPhone,
  sanitizeTemplateParam,
  toMetaRecipient,
  verifyCodeHash,
  whatsAppActionSchema,
  whatsappReminderKind,
} from '@/lib/whatsapp';

const SECRET = 'test-whatsapp-hmac-secret-0123456789';

describe('getWhatsAppPolicy', () => {
  it('defaults to disabled with no real delivery or reminders enabled', () => {
    const policy = getWhatsAppPolicy({});
    expect(policy.mode).toBe('disabled');
    expect(policy.configured).toBe(false);
    expect(policy.deliveryEnabled).toBe(false);
    expect(policy.remindersEnabled).toBe(false);
    expect(policy.apiVersion).toBe('v21.0');
    expect(policy.templates.language).toBe('en');
  });

  it('keeps delivery disabled in test mode or when credentials are incomplete', () => {
    expect(
      getWhatsAppPolicy({
        WHATSAPP_DELIVERY: 'test',
        WHATSAPP_SESSION_REMINDERS: 'on',
        WHATSAPP_ACCESS_TOKEN: 'EAAG-example-token-123456789',
        WHATSAPP_PHONE_NUMBER_ID: '123456789012',
      }).deliveryEnabled,
    ).toBe(false);
    expect(
      getWhatsAppPolicy({
        WHATSAPP_DELIVERY: 'cloud',
        WHATSAPP_SESSION_REMINDERS: 'on',
        WHATSAPP_ACCESS_TOKEN: 'short',
        WHATSAPP_PHONE_NUMBER_ID: '123456789012',
      }).remindersEnabled,
    ).toBe(false);
  });

  it('enables delivery and reminders only when cloud mode, credentials and flag are all set', () => {
    const cloudOnly = getWhatsAppPolicy({
      WHATSAPP_DELIVERY: 'cloud',
      WHATSAPP_ACCESS_TOKEN: 'EAAG-example-token-123456789',
      WHATSAPP_PHONE_NUMBER_ID: '123456789012',
      WHATSAPP_TEMPLATE_LANG: 'en_US',
    });
    expect(cloudOnly.deliveryEnabled).toBe(true);
    expect(cloudOnly.remindersEnabled).toBe(false);
    expect(cloudOnly.templates.language).toBe('en_US');

    const full = getWhatsAppPolicy({
      WHATSAPP_DELIVERY: 'cloud',
      WHATSAPP_SESSION_REMINDERS: 'on',
      WHATSAPP_ACCESS_TOKEN: 'EAAG-example-token-123456789',
      WHATSAPP_PHONE_NUMBER_ID: '123456789012',
    });
    expect(full.deliveryEnabled).toBe(true);
    expect(full.remindersEnabled).toBe(true);
  });

  it('rejects invalid delivery modes, API versions, languages and template names', () => {
    expect(() => getWhatsAppPolicy({ WHATSAPP_DELIVERY: 'twilio' })).toThrow();
    expect(() => getWhatsAppPolicy({ WHATSAPP_API_VERSION: 'latest' })).toThrow();
    expect(() => getWhatsAppPolicy({ WHATSAPP_TEMPLATE_LANG: 'english' })).toThrow();
    expect(() => getWhatsAppPolicy({ WHATSAPP_BOOKED_TEMPLATE: 'Bad Name!' })).toThrow();
  });
});

describe('phone normalization and masking', () => {
  it('normalizes valid E.164 numbers and strips formatting', () => {
    expect(normalizeWhatsAppPhone(' +91 98765-43210 ')).toBe('+919876543210');
    expect(normalizeWhatsAppPhone('+1 (415) 555-0199')).toBe('+14155550199');
    expect(toMetaRecipient('+91 98765-43210')).toBe('919876543210');
    expect(maskWhatsAppPhone('+919876543210')).toBe('+91 •••• 3210');
  });

  it('rejects missing country codes, leading zero country codes and junk', () => {
    expect(normalizeWhatsAppPhone('9876543210')).toBeNull();
    expect(normalizeWhatsAppPhone('+0123456789')).toBeNull();
    expect(normalizeWhatsAppPhone('+1234')).toBeNull();
    expect(normalizeWhatsAppPhone('+91abc')).toBeNull();
  });
});

describe('OTP hashing and verification', () => {
  it('verifies matching codes bound to user and phone, rejecting mismatches', () => {
    const hash = hashVerificationCode(SECRET, 'user-1', '+919876543210', '482910');
    expect(verifyCodeHash(hash, SECRET, 'user-1', '+919876543210', '482910')).toBe(true);
    expect(verifyCodeHash(hash, SECRET, 'user-1', '+919876543210', '482911')).toBe(false);
    expect(verifyCodeHash(hash, SECRET, 'user-2', '+919876543210', '482910')).toBe(false);
    expect(verifyCodeHash(hash, SECRET, 'user-1', '+919876543211', '482910')).toBe(false);
    expect(verifyCodeHash('not-hex', SECRET, 'user-1', '+919876543210', '482910')).toBe(false);
  });

  it('hashes phones deterministically for rate-limit keys without exposing the raw number', () => {
    const fp = hashPhoneForLimit(SECRET, '+919876543210');
    expect(fp).toHaveLength(32);
    expect(fp).not.toContain('9876543210');
    expect(hashPhoneForLimit(SECRET, '+919876543210')).toBe(fp);
    expect(hashPhoneForLimit(SECRET, '+919876543211')).not.toBe(fp);
  });
});

describe('template payload builders', () => {
  it('builds verification OTP template payload with optional copy button', () => {
    const plain = buildVerifyTemplatePayload({
      phone: '+919876543210',
      code: '123456',
      templateName: 'geez_verify_code',
      languageCode: 'en',
    });
    expect(plain.to).toBe('919876543210');
    expect(plain.template.components).toEqual([
      { type: 'body', parameters: [{ type: 'text', text: '123456' }] },
    ]);

    const withButton = buildVerifyTemplatePayload({
      phone: '+919876543210',
      code: '123456',
      templateName: 'geez_verify_code',
      languageCode: 'en',
      includeCopyButton: true,
    });
    expect(withButton.template.components).toHaveLength(2);
    expect(withButton.template.components[1]).toEqual({
      type: 'button',
      sub_type: 'url',
      index: '0',
      parameters: [{ type: 'text', text: '123456' }],
    });
  });

  it('sanitizes control chars, collapses spaces and orders reminder parameters', () => {
    expect(sanitizeTemplateParam('Morning\n\tStrength   Flow', 40)).toBe('Morning Strength Flow');
    const policy = getWhatsAppPolicy({});
    const payload = buildSessionReminderTemplatePayload({
      phone: '+91 98765 43210',
      kind: 'day',
      traineeName: 'Asha Kumar',
      title: 'Mobility\nFlow',
      startsAt: new Date('2026-12-03T13:00:00Z'),
      durationMinutes: 45,
      coachName: 'Jeeva',
      studioName: 'Geez Squad',
      templates: policy.templates,
    });
    expect(payload.to).toBe('919876543210');
    expect(payload.template.name).toBe('geez_session_day_reminder');
    const body = payload.template.components[0];
    expect(body.type).toBe('body');
    expect(body.parameters.map((p) => p.text)).toEqual([
      'Asha',
      'Mobility Flow',
      expect.stringMatching(/Thursday, 3 December · 6:30 pm – 7:15 pm IST/i),
      'Geez Squad (coach Jeeva)',
    ]);
  });
});

describe('reminder kind namespacing and schemas', () => {
  it('separates WhatsApp reminder records from email reminders and rescheduled times', () => {
    const start = new Date('2026-12-03T13:00:00Z');
    const oldStart = new Date('2026-12-02T13:00:00Z');
    expect(whatsappReminderKind('booked')).toBe('whatsapp:booked');
    expect(
      extractWhatsAppReminderKinds(
        [
          { kind: 'booked', startsAt: start },
          { kind: 'whatsapp:booked', startsAt: start },
          { kind: 'whatsapp:day', startsAt: oldStart },
        ],
        start,
      ),
    ).toEqual(['booked']);
  });

  it('validates action payloads strictly', () => {
    expect(
      whatsAppActionSchema.parse({ action: 'request_code', phone: '+91 98765 43210' }),
    ).toEqual({
      action: 'request_code',
      phone: '+919876543210',
    });
    expect(() =>
      whatsAppActionSchema.parse({ action: 'request_code', phone: '9876543210' }),
    ).toThrow();
    expect(whatsAppActionSchema.parse({ action: 'verify', code: '004219' })).toEqual({
      action: 'verify',
      code: '004219',
    });
    expect(() => whatsAppActionSchema.parse({ action: 'verify', code: '12ab' })).toThrow();
    expect(whatsAppActionSchema.parse({ action: 'opt_out' })).toEqual({ action: 'opt_out' });
  });
});
