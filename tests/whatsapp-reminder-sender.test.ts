import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fx = vi.hoisted(() => ({
  enrollments: vi.fn(),
  participation: vi.fn(),
  users: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
  sendMail: vi.fn(),
  windowCounts: new Map<string, number>(),
  fetch: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({
  db: {
    enrollment: { findMany: fx.enrollments },
    user: { findMany: fx.users },
    sessionReminder: { create: fx.claim, deleteMany: fx.release },
    rateLimit: {
      upsert: vi.fn(async ({ where }: { where: { key: string } }) => {
        const next = (fx.windowCounts.get(where.key) ?? 0) + 1;
        fx.windowCounts.set(where.key, next);
        return { key: where.key, count: next };
      }),
    },
  },
  databaseProvider: () => 'sqlite',
  isSqliteDatabase: () => true,
}));
vi.mock('@/lib/mail', () => ({ sendMail: fx.sendMail }));
vi.mock('@/lib/member-access', () => ({ participation: fx.participation }));

import { sendDueSessionReminders } from '@/lib/session-reminder-sender';

const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);

const enrollment = (
  id: string,
  userId: string,
  startsAt: Date,
  options: { phone?: string | null; verifiedAt?: Date | null; reminders?: object[] } = {},
) => ({
  id,
  userId,
  user: {
    name: 'Asha Kumar',
    email: `${userId}@example.test`,
    whatsappConsent:
      options.phone === null
        ? null
        : {
            phone: options.phone ?? '+919876543210',
            verifiedAt: options.verifiedAt === undefined ? new Date() : options.verifiedAt,
          },
  },
  class: {
    studioId: 'studio',
    hostId: 'coach',
    title: 'Mobility flow',
    startsAt,
    duration: 45,
    studio: { name: 'Geez Squad' },
  },
  reminders: options.reminders ?? [],
});

describe('WhatsApp session reminder sender', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    fx.windowCounts.clear();
    vi.stubGlobal('fetch', fx.fetch);
    vi.stubEnv('SESSION_REMINDER_EMAILS', 'off');
    vi.stubEnv('EMAIL_DELIVERY', 'disabled');
    vi.stubEnv('WHATSAPP_DELIVERY', 'cloud');
    vi.stubEnv('WHATSAPP_SESSION_REMINDERS', 'on');
    vi.stubEnv('WHATSAPP_ACCESS_TOKEN', 'EAAG-test-token-0123456789');
    vi.stubEnv('WHATSAPP_PHONE_NUMBER_ID', '123456789012');
    fx.participation.mockResolvedValue({ allowed: true, reason: '' });
    fx.users.mockResolvedValue([{ id: 'coach', name: 'Jeeva' }]);
    fx.claim.mockImplementation(async ({ data }) => ({ id: `claim-${data.enrollmentId}` }));
    fx.release.mockResolvedValue({ count: 1 });
    fx.fetch.mockResolvedValue(
      new Response(JSON.stringify({ messages: [{ id: 'wamid.1' }] }), { status: 200 }),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('sends nothing when WHATSAPP_SESSION_REMINDERS is not enabled', async () => {
    vi.stubEnv('WHATSAPP_SESSION_REMINDERS', 'off');
    expect(await sendDueSessionReminders()).toEqual({ sent: 0, skipped: 'disabled' });
    expect(fx.enrollments).not.toHaveBeenCalled();
    expect(fx.fetch).not.toHaveBeenCalled();
  });

  it('queries only verified WhatsApp consents and claims whatsapp: namespaced reminders', async () => {
    const start = inHours(20);
    fx.enrollments.mockResolvedValue([
      enrollment('e1', 'member', start, {
        reminders: [{ kind: 'day', startsAt: start }], // email already sent, WhatsApp still due
      }),
      enrollment('e2', 'unverified', start, { verifiedAt: null }),
    ]);
    const result = await sendDueSessionReminders({ classId: 'class-1' });
    expect(result).toEqual({ sent: 0, whatsappSent: 1 });
    expect(fx.enrollments.mock.calls[0][0].where).toMatchObject({
      classId: 'class-1',
      user: { whatsappConsent: { is: { verifiedAt: { not: null } } } },
    });
    expect(fx.claim).toHaveBeenCalledTimes(1);
    expect(fx.claim.mock.calls[0][0].data).toEqual({
      enrollmentId: 'e1',
      kind: 'whatsapp:day',
      startsAt: start,
    });
    expect(fx.fetch).toHaveBeenCalledTimes(1);
    const payload = JSON.parse(fx.fetch.mock.calls[0][1].body);
    expect(payload.template.name).toBe('geez_session_day_reminder');
    expect(payload.to).toBe('919876543210');
  });

  it('enforces the daily per-user cap and releases claims on rate limit or delivery failure', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const start = inHours(0.5);
    fx.enrollments.mockResolvedValue(
      Array.from({ length: 7 }, (_, i) => enrollment(`e${i}`, 'member', start)),
    );
    fx.fetch.mockResolvedValueOnce(new Response('fail', { status: 500 }));
    const result = await sendDueSessionReminders();
    // 1st fails (releases claim), 2nd–6th send (5 sent), 7th hits daily cap of 6 (releases claim).
    expect(result).toEqual({ sent: 0, whatsappSent: 5 });
    expect(fx.release).toHaveBeenCalledTimes(2);
    expect(fx.release).toHaveBeenCalledWith({ where: { id: 'claim-e0' } });
    expect(fx.release).toHaveBeenCalledWith({ where: { id: 'claim-e6' } });
  });

  it('skips reminders already claimed by another concurrent sender', async () => {
    const start = inHours(48);
    fx.enrollments.mockResolvedValue([enrollment('e1', 'member', start)]);
    fx.claim.mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }));
    expect(await sendDueSessionReminders()).toEqual({ sent: 0, whatsappSent: 0 });
    expect(fx.fetch).not.toHaveBeenCalled();
  });
});
