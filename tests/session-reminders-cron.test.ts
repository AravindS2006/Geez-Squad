import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fx = vi.hoisted(() => ({
  enrollments: vi.fn(),
  participation: vi.fn(),
  users: vi.fn(),
  claim: vi.fn(),
  release: vi.fn(),
  sendMail: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/db', () => ({
  db: {
    enrollment: { findMany: fx.enrollments },
    user: { findMany: fx.users },
    sessionReminder: { create: fx.claim, deleteMany: fx.release },
  },
  databaseProvider: () => 'sqlite',
  isSqliteDatabase: () => true,
}));
vi.mock('@/lib/mail', () => ({ sendMail: fx.sendMail }));
vi.mock('@/lib/member-access', () => ({ participation: fx.participation }));
import { GET } from '../src/app/api/session-reminders/cron/route';
import { sendDueSessionReminders } from '../src/lib/session-reminder-sender';

const secret = 'local-cron-test-value-0123456789';
const call = (auth = `Bearer ${secret}`) =>
  GET(
    new Request('http://localhost/api/session-reminders/cron', {
      headers: { authorization: auth },
    }),
  );
const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000);
const enrollment = (id: string, userId: string, startsAt: Date, reminders = [] as object[]) => ({
  id,
  userId,
  user: { email: `${userId}@example.test`, name: 'Asha Kumar' },
  class: {
    studioId: 'studio',
    hostId: 'coach',
    title: 'Mobility flow',
    startsAt,
    duration: 45,
    studio: { name: 'Geez Squad' },
  },
  reminders,
});

describe('session reminder sender', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubEnv('CRON_SECRET', secret);
    vi.stubEnv('SESSION_REMINDER_EMAILS', 'on');
    vi.stubEnv('EMAIL_DELIVERY', 'smtp');
    fx.participation.mockImplementation(async (_studio: string, userId: string) => ({
      allowed: userId !== 'former',
      reason: '',
    }));
    fx.users.mockResolvedValue([{ id: 'coach', name: 'Jeeva' }]);
    fx.claim.mockImplementation(async ({ data }) => ({ id: `claim-${data.enrollmentId}` }));
    fx.release.mockResolvedValue({ count: 1 });
    fx.sendMail.mockResolvedValue(undefined);
  });
  afterEach(() => vi.unstubAllEnvs());

  it('refuses callers without the cron secret and does nothing while switched off', async () => {
    expect((await call('Bearer wrong')).status).toBe(401);
    vi.stubEnv('SESSION_REMINDER_EMAILS', '');
    const off = await call();
    expect(await off.json()).toMatchObject({ sent: 0, skipped: 'disabled' });
    expect(fx.enrollments).not.toHaveBeenCalled();
  });

  it('queries only verified trainees in scheduled sessions of active studios', async () => {
    fx.enrollments.mockResolvedValue([]);
    await call();
    expect(fx.enrollments.mock.calls[0][0].where).toMatchObject({
      user: { emailVerified: true },
      class: { status: 'scheduled', studio: { status: 'active' } },
    });
  });

  it('claims, then sends the one due email to the trainee, skipping ineligible members', async () => {
    const start = inHours(20);
    fx.enrollments.mockResolvedValue([
      enrollment('e1', 'member', start, [{ kind: 'booked', startsAt: start }]),
      enrollment('e2', 'former', start),
    ]);
    const response = await call();
    expect(await response.json()).toEqual({ ok: true, sent: 1 });
    expect(fx.claim).toHaveBeenCalledTimes(1);
    expect(fx.claim.mock.calls[0][0].data).toEqual({
      enrollmentId: 'e1',
      kind: 'day',
      startsAt: start,
    });
    expect(fx.sendMail).toHaveBeenCalledTimes(1);
    expect(fx.sendMail.mock.calls[0][0]).toBe('member@example.test');
    expect(fx.sendMail.mock.calls[0][1].subject).toMatch(/^Tomorrow: Mobility flow/);
    expect(fx.sendMail.mock.calls[0][1].text).toContain('with coach Jeeva');
    // Eligibility is checked for the session's studio and studio day (IST).
    expect(fx.participation).toHaveBeenCalledWith('studio', 'former', expect.any(String));
  });

  it('pages past the first batch so later sessions are not starved', async () => {
    const start = inHours(48);
    const page = Array.from({ length: 300 }, (_, i) =>
      enrollment(`e${i}`, 'member', start, [{ kind: 'booked', startsAt: start }]),
    );
    fx.enrollments
      .mockResolvedValueOnce(page)
      .mockResolvedValueOnce([enrollment('late', 'member2', start)]);
    expect(await (await call()).json()).toEqual({ ok: true, sent: 1 });
    expect(fx.enrollments).toHaveBeenCalledTimes(2);
    expect(fx.enrollments.mock.calls[1][0]).toMatchObject({ skip: 300, take: 300 });
    expect(fx.claim.mock.calls[0][0].data.enrollmentId).toBe('late');
  });

  it('treats reminders for an earlier start time as unsent after a reschedule', async () => {
    const start = inHours(48);
    fx.enrollments.mockResolvedValue([
      enrollment('e1', 'member', start, [{ kind: 'booked', startsAt: inHours(30) }]),
    ]);
    await call();
    expect(fx.claim.mock.calls[0][0].data.kind).toBe('booked');
  });

  it('skips an email another run already claimed, and releases a claim when delivery fails', async () => {
    const start = inHours(0.5);
    fx.enrollments.mockResolvedValue([
      enrollment('e1', 'member', start),
      enrollment('e2', 'member2', start),
    ]);
    fx.claim
      .mockRejectedValueOnce(Object.assign(new Error('unique'), { code: 'P2002' }))
      .mockResolvedValueOnce({ id: 'claim-e2' });
    fx.sendMail.mockRejectedValueOnce(new Error('smtp down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await call();
    expect(await response.json()).toEqual({ ok: true, sent: 0 });
    expect(fx.sendMail).toHaveBeenCalledTimes(1);
    expect(fx.release).toHaveBeenCalledWith({ where: { id: 'claim-e2' } });
  });

  it('sends a newly scheduled session its booked email at once, scoped to that session', async () => {
    const start = inHours(72);
    fx.enrollments.mockResolvedValue([enrollment('e1', 'member', start)]);
    expect(await sendDueSessionReminders({ classId: 'class-1' })).toEqual({ sent: 1 });
    expect(fx.enrollments.mock.calls[0][0].where).toMatchObject({
      classId: 'class-1',
      user: { emailVerified: true },
      class: { status: 'scheduled', studio: { status: 'active' } },
    });
    expect(fx.claim.mock.calls[0][0].data).toEqual({
      enrollmentId: 'e1',
      kind: 'booked',
      startsAt: start,
    });
    expect(fx.sendMail.mock.calls[0][1].subject).toMatch(/^Booked: Mobility flow/);
  });

  it('does nothing at scheduling time while reminders are switched off', async () => {
    vi.stubEnv('SESSION_REMINDER_EMAILS', '');
    expect(await sendDueSessionReminders({ classId: 'class-1' })).toMatchObject({ sent: 0 });
    expect(fx.enrollments).not.toHaveBeenCalled();
  });
});
