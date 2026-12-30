import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hashVerificationCode } from '@/lib/whatsapp';

const fx = vi.hoisted(() => ({
  requireUser: vi.fn(),
  rateLimit: vi.fn(),
  localRateLimit: vi.fn(),
  consentFind: vi.fn(),
  consentUpsert: vi.fn(),
  consentUpdate: vi.fn(),
  consentUpdateMany: vi.fn(),
  consentDeleteMany: vi.fn(),
  auditCreate: vi.fn(),
  windowCounts: new Map<string, number>(),
  fetch: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/security', async () => {
  const actual = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
  return {
    ...actual,
    requireUser: fx.requireUser,
    rateLimit: fx.rateLimit,
    localRateLimit: fx.localRateLimit,
  };
});
vi.mock('@/lib/db', () => {
  const client = {
    whatsAppConsent: {
      findUnique: fx.consentFind,
      upsert: fx.consentUpsert,
      update: fx.consentUpdate,
      updateMany: fx.consentUpdateMany,
      deleteMany: fx.consentDeleteMany,
    },
    auditEvent: { create: fx.auditCreate },
    rateLimit: {
      upsert: vi.fn(async ({ where }: { where: { key: string } }) => {
        const next = (fx.windowCounts.get(where.key) ?? 0) + 1;
        fx.windowCounts.set(where.key, next);
        return { key: where.key, count: next };
      }),
    },
  };
  return {
    db: {
      ...client,
      $transaction: async (fn: (tx: typeof client) => Promise<unknown>) => fn(client),
    },
    databaseProvider: () => 'sqlite',
    isSqliteDatabase: () => true,
  };
});

import { DELETE, GET, POST } from '../src/app/api/whatsapp-consent/route';

const SECRET = 'test-whatsapp-route-secret-0123456789';
const ORIGIN = 'http://localhost:3000';

const jsonRequest = (body: unknown, origin = ORIGIN) =>
  new Request(`${ORIGIN}/api/whatsapp-consent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', origin },
    body: JSON.stringify(body),
  });

const enableCloudEnv = () => {
  vi.stubEnv('BETTER_AUTH_URL', ORIGIN);
  vi.stubEnv('WHATSAPP_CODE_SECRET', SECRET);
  vi.stubEnv('WHATSAPP_DELIVERY', 'cloud');
  vi.stubEnv('WHATSAPP_SESSION_REMINDERS', 'on');
  vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'EAAG-test-token-0123456789');
  vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '123456789012');
};

describe('/api/whatsapp-consent', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fx.windowCounts.clear();
    vi.stubGlobal('fetch', fx.fetch);
    vi.stubEnv('BETTER_AUTH_URL', ORIGIN);
    vi.stubEnv('WHATSAPP_CODE_SECRET', SECRET);
    vi.stubEnv('WHATSAPP_DELIVERY', 'disabled');
    vi.stubEnv('WHATSAPP_SESSION_REMINDERS', 'off');
    fx.requireUser.mockResolvedValue({ id: 'user-1', name: 'Asha', email: 'asha@example.test' });
    fx.rateLimit.mockResolvedValue(undefined);
    fx.localRateLimit.mockReturnValue(undefined);
    fx.auditCreate.mockResolvedValue({});
    fx.consentDeleteMany.mockResolvedValue({ count: 1 });
    fx.consentUpdateMany.mockResolvedValue({ count: 1 });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('returns disabled status and masked consent without leaking codeHash', async () => {
    fx.consentFind.mockResolvedValue({
      phone: '+919876543210',
      verifiedAt: null,
      codeHash: 'secret-hash',
      expiresAt: new Date(Date.now() + 60_000),
    });
    const res = await GET(new Request(`${ORIGIN}/api/whatsapp-consent`));
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('private, no-store');
    const body = await res.json();
    expect(body).toEqual({
      available: false,
      remindersEnabled: false,
      templateLanguage: 'en',
      consent: {
        maskedPhone: '+91 •••• 3210',
        verified: false,
        verifiedAt: null,
        pendingVerification: true,
        expiresAt: expect.any(String),
      },
    });
    expect(JSON.stringify(body)).not.toContain('secret-hash');
    expect(JSON.stringify(body)).not.toContain('9876543210');
  });

  it('fails closed with 503 and makes no outbound call when delivery is disabled', async () => {
    const res = await POST(jsonRequest({ action: 'request_code', phone: '+919876543210' }));
    expect(res.status).toBe(503);
    expect(fx.fetch).not.toHaveBeenCalled();
    expect(fx.consentUpsert).not.toHaveBeenCalled();
  });

  it('sends an approved OTP template, stores only a hash, and enforces rate limits', async () => {
    enableCloudEnv();
    fx.fetch.mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }),
    );
    fx.consentUpsert.mockImplementation(async ({ create }) => create);

    const res = await POST(jsonRequest({ action: 'request_code', phone: '+91 98765-43210' }));
    expect(res.status).toBe(200);
    expect(fx.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = fx.fetch.mock.calls[0];
    expect(url).toBe('https://graph.facebook.com/v21.0/123456789012/messages');
    const sent = JSON.parse(init.body);
    expect(sent.template.name).toBe('geez_verify_code');
    expect(sent.to).toBe('919876543210');
    const sentCode = sent.template.components[0].parameters[0].text;
    expect(sentCode).toMatch(/^\d{6}$/);

    const savedData = fx.consentUpsert.mock.calls[0][0].create;
    expect(savedData.verifiedAt).toBeNull();
    expect(savedData.codeHash).toBe(
      hashVerificationCode(SECRET, 'user-1', '+919876543210', sentCode),
    );

    const body = await res.json();
    expect(JSON.stringify(body)).not.toContain(sentCode);
    expect(fx.auditCreate).toHaveBeenCalledWith({
      data: { actorId: 'user-1', targetId: 'user-1', action: 'whatsapp.code_requested' },
    });

    // 2nd and 3rd succeed; 4th in the 15-minute window is rejected with 429.
    expect(
      (await POST(jsonRequest({ action: 'request_code', phone: '+919876543210' }))).status,
    ).toBe(200);
    expect(
      (await POST(jsonRequest({ action: 'request_code', phone: '+919876543210' }))).status,
    ).toBe(200);
    expect(
      (await POST(jsonRequest({ action: 'request_code', phone: '+919876543210' }))).status,
    ).toBe(429);
  });

  it('preserves existing consent when Meta delivery fails', async () => {
    enableCloudEnv();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    fx.fetch.mockResolvedValue(new Response('error', { status: 500 }));
    const res = await POST(jsonRequest({ action: 'request_code', phone: '+919876543210' }));
    expect(res.status).toBe(502);
    expect(fx.consentUpsert).not.toHaveBeenCalled();
  });

  it('verifies a matching code, rejects wrong codes and invalidates after max attempts', async () => {
    const code = '654321';
    const hash = hashVerificationCode(SECRET, 'user-1', '+919876543210', code);
    fx.consentFind.mockResolvedValue({
      phone: '+919876543210',
      verifiedAt: null,
      codeHash: hash,
      expiresAt: new Date(Date.now() + 60_000),
    });
    fx.consentUpdate.mockImplementation(async ({ data }) => ({
      phone: '+919876543210',
      verifiedAt: data.verifiedAt ?? null,
      codeHash: data.codeHash ?? null,
      expiresAt: data.expiresAt ?? null,
    }));

    expect((await POST(jsonRequest({ action: 'verify', code: '000000' }))).status).toBe(400);
    const ok = await POST(jsonRequest({ action: 'verify', code }));
    expect(ok.status).toBe(200);
    expect((await ok.json()).consent.verified).toBe(true);
    expect(fx.auditCreate).toHaveBeenCalledWith({
      data: { actorId: 'user-1', targetId: 'user-1', action: 'whatsapp.verified' },
    });

    // Exhaust remaining attempts in the 15m window (total limit 5).
    for (let i = 0; i < 3; i++) {
      expect((await POST(jsonRequest({ action: 'verify', code: '111111' }))).status).toBe(400);
    }
    expect((await POST(jsonRequest({ action: 'verify', code }))).status).toBe(429);
    expect(fx.consentUpdateMany).toHaveBeenCalledWith({
      where: { userId: 'user-1', verifiedAt: null },
      data: { codeHash: null, expiresAt: null },
    });
  });

  it('clears expired verification codes and supports idempotent opt-out via POST and DELETE', async () => {
    fx.consentFind.mockResolvedValue({
      phone: '+919876543210',
      verifiedAt: null,
      codeHash: 'a'.repeat(64),
      expiresAt: new Date(Date.now() - 1000),
    });
    const expired = await POST(jsonRequest({ action: 'verify', code: '123456' }));
    expect(expired.status).toBe(400);
    expect(fx.consentUpdate).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: { codeHash: null, expiresAt: null },
    });

    const optOut = await POST(jsonRequest({ action: 'opt_out' }));
    expect(optOut.status).toBe(200);
    expect(await optOut.json()).toEqual({ ok: true, removed: true, consent: null });

    const del = await DELETE(
      new Request(`${ORIGIN}/api/whatsapp-consent`, {
        method: 'DELETE',
        headers: { origin: ORIGIN },
      }),
    );
    expect(del.status).toBe(200);
    expect(fx.consentDeleteMany).toHaveBeenCalledTimes(2);
  });
});
