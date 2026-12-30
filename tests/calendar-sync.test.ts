import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';
import { TestApiError } from './route-mocks';

const mocks = vi.hoisted(() => ({
  requireUser: vi.fn(),
  readJson: vi.fn(),
  rateLimit: vi.fn(),
  localRateLimit: vi.fn(),
  readCalendarAgenda: vi.fn(),
  connFindUnique: vi.fn(),
  connFindFirst: vi.fn(),
  connFindMany: vi.fn(),
  connUpsert: vi.fn(),
  connUpdate: vi.fn(),
  connDelete: vi.fn(),
  auditCreate: vi.fn(),
  transaction: vi.fn(),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/auth', () => ({
  emailPolicy: { requireVerification: false },
}));
vi.mock('@/lib/security', () => ({
  ApiError: TestApiError,
  requireUser: mocks.requireUser,
  readJson: mocks.readJson,
  rateLimit: mocks.rateLimit,
  localRateLimit: mocks.localRateLimit,
  safeError: (error: unknown) => {
    if (error instanceof TestApiError) {
      return Response.json({ error: error.message, code: error.code }, { status: error.status });
    }
    if (error instanceof ZodError) {
      return Response.json(
        { error: error.issues[0]?.message ?? 'Please check the fields.' },
        { status: 400 },
      );
    }
    return Response.json({ error: 'Something went wrong.' }, { status: 500 });
  },
}));
vi.mock('@/lib/request-log', () => ({
  loggedRoute: (_route: string, handler: (...args: unknown[]) => Promise<Response>) => handler,
}));
vi.mock('@/lib/calendar-server', () => ({
  readCalendarAgenda: mocks.readCalendarAgenda,
}));
vi.mock('@/lib/db', () => {
  const tx = {
    calendarConnection: {
      findUnique: mocks.connFindUnique,
      findFirst: mocks.connFindFirst,
      findMany: mocks.connFindMany,
      upsert: mocks.connUpsert,
      update: mocks.connUpdate,
      delete: mocks.connDelete,
    },
    auditEvent: {
      create: mocks.auditCreate,
    },
  };
  mocks.transaction.mockImplementation(async (fn: (client: typeof tx) => unknown) => fn(tx));
  return {
    db: {
      ...tx,
      $transaction: mocks.transaction,
    },
  };
});

import {
  createPkcePair,
  hashIcsSecret,
  isCalendarEncryptionConfigured,
  sealCalendarJson,
  sealOAuthHandshake,
  unsealCalendarJson,
  verifyIcsSecret,
} from '@/lib/calendar-crypto';
import {
  buildGoogleCalendarEventBody,
  buildOutlookCalendarEventBody,
  buildSubscriptionIcs,
  calendarSyncRequestSchema,
  hasRemoteDrift,
  isAppleFeedEvent,
  isCommittedCalendarEvent,
  parseGoogleRemoteEvent,
  parseIcsFeedToken,
  parseOutlookRemoteEvent,
  pruneSyncItems,
  stableEventFingerprint,
  type SealedOAuthSyncState,
} from '@/lib/calendar-sync';
import {
  completeOAuthCallback,
  createOAuthStartHandshake,
  disconnectCalendarProvider,
  listCalendarConnections,
  manageAppleIcsFeed,
  renderAppleIcsSubscription,
  runCalendarSync,
} from '@/lib/calendar-sync-server';
import { calendarEventKey, calendarEventUid, type CalendarEvent } from '@/lib/calendar';
import { GET as connectionsGet } from '@/app/api/calendar/connections/route';
import { POST as oauthStartPost } from '@/app/api/calendar/oauth/start/route';
import { GET as oauthCallbackGet } from '@/app/api/calendar/oauth/callback/[provider]/route';
import { POST as syncPost } from '@/app/api/calendar/sync/route';
import { POST as disconnectPost } from '@/app/api/calendar/disconnect/route';
import { POST as icsManagePost } from '@/app/api/calendar/ics/route';
import { GET as icsFeedGet } from '@/app/api/calendar/ics/[token]/route';

const TEST_KEY = 'unit-test-calendar-token-key-0123456789abcdef';
const TEST_AUTH_SECRET = 'unit-test-better-auth-secret-0123456789abcdef';

function makeEvent(overrides: Partial<CalendarEvent> = {}): CalendarEvent {
  const id = overrides.id ?? 'ev1';
  const kind = overrides.kind ?? 'online';
  const startsAt = overrides.startsAt ?? '2027-01-10T10:00:00.000Z';
  const duration = overrides.duration ?? 45;
  return {
    key: calendarEventKey(kind, id),
    id,
    kind,
    uid: calendarEventUid(kind, id),
    title: 'Strength session',
    startsAt,
    duration,
    endsAt: new Date(Date.parse(startsAt) + duration * 60_000).toISOString(),
    status: 'scheduled',
    hostId: 'coach-1',
    hostName: 'Alex Morgan',
    location: kind === 'online' ? 'Online live room' : 'Main studio',
    capacity: 10,
    bookedCount: 2,
    waitlistCount: 0,
    viewerStatus: 'enrolled',
    waitlistPosition: null,
    canOpenRoom: kind === 'online',
    canManage: false,
    eligibleToBook: false,
    sequence: 1,
    ...overrides,
  };
}

function makeConnectionRow(
  userId: string,
  provider: 'google' | 'outlook',
  creds: Record<string, unknown>,
  state: SealedOAuthSyncState,
  id = 'conn_test_12345',
) {
  return {
    id,
    userId,
    provider,
    credentials: sealCalendarJson(creds, 'credentials', userId, provider),
    stateJson: { v: 1, sealed: sealCalendarJson(state, 'state', userId, provider) },
  };
}

function emptyState(provider: 'google' | 'outlook'): SealedOAuthSyncState {
  return {
    v: 1,
    provider,
    timeZone: 'Asia/Kolkata',
    lastSyncedAt: null,
    lastSyncStatus: 'idle',
    lastError: null,
    needsReconnect: false,
    items: {},
  };
}

function readPersistedState(
  call: { data: { stateJson: { v: number; sealed: string } } },
  userId: string,
  provider: 'google' | 'outlook',
): SealedOAuthSyncState {
  return unsealCalendarJson<SealedOAuthSyncState>(
    call.data.stateJson.sealed,
    'state',
    userId,
    provider,
  );
}

const originalEnv = { ...process.env };

beforeEach(() => {
  vi.clearAllMocks();
  process.env = {
    ...originalEnv,
    BETTER_AUTH_URL: 'https://geez.example.test',
    BETTER_AUTH_SECRET: TEST_AUTH_SECRET,
    CALENDAR_TOKEN_KEY: TEST_KEY,
    GOOGLE_CALENDAR_CLIENT_ID: 'google-client-id.apps.googleusercontent.com',
    GOOGLE_CALENDAR_CLIENT_SECRET: 'google-client-secret-placeholder',
    MICROSOFT_CALENDAR_CLIENT_ID: 'ms-client-id-placeholder',
    MICROSOFT_CALENDAR_CLIENT_SECRET: 'ms-client-secret-placeholder',
    MICROSOFT_CALENDAR_TENANT_ID: 'common',
  };
  mocks.rateLimit.mockResolvedValue(undefined);
  mocks.localRateLimit.mockReturnValue(undefined);
  mocks.auditCreate.mockResolvedValue({ id: 'audit-1' });
  mocks.connFindMany.mockResolvedValue([]);
  mocks.connFindUnique.mockResolvedValue(null);
  mocks.connFindFirst.mockResolvedValue(null);
  mocks.connUpsert.mockResolvedValue({ id: 'conn_apple_12345' });
  mocks.connUpdate.mockResolvedValue({ id: 'conn_test_12345' });
  mocks.connDelete.mockResolvedValue({ id: 'conn_test_12345' });
  mocks.readCalendarAgenda.mockResolvedValue({
    weekStart: '2027-01-01',
    weekEnd: '2027-03-31',
    timeZone: 'Asia/Kolkata',
    role: 'trainee',
    events: [],
    truncated: false,
  });
});

afterEach(() => {
  process.env = { ...originalEnv };
});

describe('calendar-crypto', () => {
  it('seals and unseals JSON with AES-256-GCM bound to user and provider AAD', () => {
    const sealed = sealCalendarJson(
      { accessToken: 'tok-abc', refreshToken: 'ref-xyz' },
      'credentials',
      'user-1',
      'google',
    );
    expect(sealed.startsWith('v1.')).toBe(true);
    expect(sealed).not.toContain('tok-abc');
    expect(unsealCalendarJson(sealed, 'credentials', 'user-1', 'google')).toEqual({
      accessToken: 'tok-abc',
      refreshToken: 'ref-xyz',
    });
    expect(() => unsealCalendarJson(sealed, 'credentials', 'user-2', 'google')).toThrow();
    expect(() => unsealCalendarJson(sealed, 'credentials', 'user-1', 'outlook')).toThrow();
    expect(() => unsealCalendarJson(sealed, 'state', 'user-1', 'google')).toThrow();

    const tampered = `${sealed.slice(0, -2)}${sealed.endsWith('aa') ? 'bb' : 'aa'}`;
    expect(() => unsealCalendarJson(tampered, 'credentials', 'user-1', 'google')).toThrow();
  });

  it('fails closed for missing or short keys and falls back to BETTER_AUTH_SECRET only when dedicated key is unset', () => {
    delete process.env.CALENDAR_TOKEN_KEY;
    expect(isCalendarEncryptionConfigured()).toBe(true);

    const withFallback = sealCalendarJson({ ok: true }, 'state', 'u1', 'google');
    process.env.CALENDAR_TOKEN_KEY = TEST_KEY;
    expect(() => unsealCalendarJson(withFallback, 'state', 'u1', 'google')).toThrow();

    process.env.CALENDAR_TOKEN_KEY = 'too-short';
    expect(isCalendarEncryptionConfigured()).toBe(false);
    expect(() => sealCalendarJson({ ok: true }, 'state', 'u1', 'google')).toThrow();
  });

  it('generates PKCE S256 pairs and verifies keyed HMAC ICS tokens in constant time', () => {
    const pkce = createPkcePair();
    expect(pkce.verifier.length).toBeGreaterThanOrEqual(43);
    expect(pkce.challenge.length).toBeGreaterThanOrEqual(43);
    expect(pkce.challenge).not.toBe(pkce.verifier);

    const secret = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH';
    const digest = hashIcsSecret(secret);
    expect(digest).not.toContain(secret);
    expect(verifyIcsSecret(secret, digest)).toBe(true);
    expect(verifyIcsSecret(`${secret}x`, digest)).toBe(false);
  });
});

describe('calendar-sync pure helpers', () => {
  it('filters to committed events and cancelled committed events only', () => {
    expect(isCommittedCalendarEvent(makeEvent({ viewerStatus: 'hosting' }))).toBe(true);
    expect(isCommittedCalendarEvent(makeEvent({ viewerStatus: 'enrolled' }))).toBe(true);
    expect(isCommittedCalendarEvent(makeEvent({ viewerStatus: 'booked' }))).toBe(true);
    expect(isCommittedCalendarEvent(makeEvent({ viewerStatus: 'waitlisted' }))).toBe(false);
    expect(isCommittedCalendarEvent(makeEvent({ viewerStatus: null }))).toBe(false);
    expect(isAppleFeedEvent(makeEvent({ viewerStatus: 'waitlisted' }))).toBe(false);
    expect(isAppleFeedEvent(makeEvent({ viewerStatus: null }))).toBe(false);
    expect(isAppleFeedEvent(makeEvent({ status: 'cancelled', viewerStatus: 'cancelled' }))).toBe(
      true,
    );
  });

  it('builds Google and Outlook payloads in UTC with stable identifiers and no roster fields', () => {
    const event = makeEvent({
      title: 'Mobility lab',
      roster: [{ id: 'u9', name: 'Private Peer Name', status: 'booked' }],
    });
    const google = buildGoogleCalendarEventBody(event, 'https://geez.example.test');
    expect(google.iCalUID).toBe(event.uid);
    expect(google.start).toEqual({ dateTime: event.startsAt, timeZone: 'UTC' });
    expect(google.extendedProperties.private.geezSquadKey).toBe(event.key);
    expect(JSON.stringify(google)).not.toContain('Private Peer Name');

    const outlook = buildOutlookCalendarEventBody(event, {
      transactionId: 'tx-123',
      appOrigin: 'https://geez.example.test',
    });
    expect(outlook.transactionId).toBe('tx-123');
    expect(outlook.start).toEqual({ dateTime: '2027-01-10T10:00:00', timeZone: 'UTC' });
    expect(JSON.stringify(outlook)).not.toContain('Private Peer Name');
  });

  it('parses provider events, detects remote drift, validates sync schemas, and adds RFC 7986 refresh lines', () => {
    const gParsed = parseGoogleRemoteEvent({
      id: 'g-1',
      etag: '"etag-2"',
      summary: '[Online] Edited title',
      start: { dateTime: '2027-01-10T11:00:00Z' },
      end: { dateTime: '2027-01-10T11:45:00Z' },
      status: 'confirmed',
    });
    expect(
      hasRemoteDrift(
        {
          etag: '"etag-1"',
          lastPushedTitle: '[Online] Strength session',
          lastPushedStartsAt: '2027-01-10T10:00:00.000Z',
          lastPushedEndsAt: '2027-01-10T10:45:00.000Z',
        },
        gParsed,
      ),
    ).toBe(true);

    const oParsed = parseOutlookRemoteEvent({
      id: 'ms-1',
      changeKey: 'ck-1',
      subject: '[Online] Strength session',
      start: { dateTime: '2027-01-10T10:00:00', timeZone: 'UTC' },
      end: { dateTime: '2027-01-10T10:45:00', timeZone: 'UTC' },
      isCancelled: false,
    });
    expect(oParsed.etag).toBe('W/"ck-1"');
    expect(oParsed.startsAt).toBe('2027-01-10T10:00:00.000Z');

    expect(
      calendarSyncRequestSchema.safeParse({ provider: 'google', conflictKey: 'online:1' }).success,
    ).toBe(false);

    const ics = buildSubscriptionIcs([makeEvent()], { timeZone: 'Asia/Kolkata' });
    expect(ics).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(ics).toContain('X-PUBLISHED-TTL:PT1H');
    expect(stableEventFingerprint(makeEvent())).not.toBe(
      stableEventFingerprint(makeEvent({ title: 'Different' })),
    );

    const pruned = pruneSyncItems(
      {
        oldRemoved: {
          eventKey: 'online:old',
          kind: 'online',
          uid: 'online-old@geezsquad',
          remoteId: 'r1',
          etag: null,
          status: 'removed',
          lastPushedHash: 'f1:0',
          lastPushedSequence: 0,
          lastPushedTitle: 'Old',
          lastPushedStartsAt: '2026-01-01T10:00:00.000Z',
          lastPushedEndsAt: '2026-01-01T11:00:00.000Z',
          lastPushedStatus: 'cancelled',
          lastSyncedAt: '2026-01-01T12:00:00.000Z',
        },
        keepConflict: {
          eventKey: 'online:c',
          kind: 'online',
          uid: 'online-c@geezsquad',
          remoteId: 'r2',
          etag: '"e"',
          status: 'conflict',
          lastPushedHash: 'f1:1',
          lastPushedSequence: 0,
          lastPushedTitle: 'Conflict',
          lastPushedStartsAt: '2026-01-01T10:00:00.000Z',
          lastPushedEndsAt: '2026-01-01T11:00:00.000Z',
          lastPushedStatus: 'scheduled',
          lastSyncedAt: '2026-01-01T12:00:00.000Z',
        },
      },
      new Date('2027-01-01T00:00:00.000Z'),
    );
    expect(pruned.oldRemoved).toBeUndefined();
    expect(pruned.keepConflict).toBeDefined();
    expect(parseIcsFeedToken('bad-token')).toBeNull();
  });
});

describe('OAuth handshake, sync engine, and conflict handling', () => {
  it('builds PKCE OAuth start URL with path-only redirect_uri and HttpOnly __Host- cookie on HTTPS', () => {
    const start = createOAuthStartHandshake({
      userId: 'user-1',
      provider: 'google',
      requestUrl: 'https://geez.example.test/api/calendar/oauth/start',
      timeZone: 'Asia/Kolkata',
    });
    const url = new URL(start.authorizeUrl);
    expect(url.origin).toBe('https://accounts.google.com');
    expect(url.searchParams.get('redirect_uri')).toBe(
      'https://geez.example.test/api/calendar/oauth/callback/google',
    );
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('access_type')).toBe('offline');
    expect(start.authorizeUrl).not.toContain('google-client-secret');
    expect(start.setCookie).toContain('__Host-geez_cal_oauth_google=');
    expect(start.setCookie).toContain('HttpOnly');
    expect(start.setCookie).toContain('SameSite=Lax');
    expect(start.setCookie).toContain('Secure');

    const outlookStart = createOAuthStartHandshake({
      userId: 'user-1',
      provider: 'outlook',
      requestUrl: 'https://geez.example.test/api/calendar/oauth/start',
    });
    const outlookUrl = new URL(outlookStart.authorizeUrl);
    expect(outlookUrl.origin).toBe('https://login.microsoftonline.com');
    expect(outlookUrl.searchParams.get('redirect_uri')).toBe(
      'https://geez.example.test/api/calendar/oauth/callback/outlook',
    );
    expect(outlookUrl.searchParams.get('code_challenge_method')).toBe('S256');
    expect(outlookUrl.searchParams.get('scope')).toContain('Calendars.ReadWrite');
  });

  it('rejects callback with mismatched userId (account-swap CSRF) and accepts valid callback', async () => {
    const sealed = sealOAuthHandshake(
      {
        v: 1,
        userId: 'user-victim',
        provider: 'google',
        state: 'state-token-123456',
        codeVerifier: 'verifier-123456',
        timeZone: 'Asia/Kolkata',
        expiresAt: Date.now() + 60_000,
      },
      'google',
    );
    const badReq = new Request(
      'https://geez.example.test/api/calendar/oauth/callback/google?code=abc&state=state-token-123456',
      { headers: { cookie: `__Host-geez_cal_oauth_google=${encodeURIComponent(sealed)}` } },
    );
    const rejected = await completeOAuthCallback({
      userId: 'user-attacker',
      request: badReq,
      provider: 'google',
      code: 'abc',
      state: 'state-token-123456',
      providerError: null,
    });
    expect(rejected.status).toBe('invalid_state');
    expect(mocks.connUpsert).not.toHaveBeenCalled();

    const fetchMock = vi.fn().mockImplementation(async (input: string) => {
      if (input.includes('oauth2.googleapis.com/token')) {
        return Response.json({
          access_token: 'new-access-token',
          refresh_token: 'new-refresh-token',
          expires_in: 3600,
          scope: 'https://www.googleapis.com/auth/calendar.events openid email',
        });
      }
      return Response.json({ email: 'member@example.test' });
    });
    mocks.connUpsert.mockResolvedValue({ id: 'conn-g-1' });
    const ok = await completeOAuthCallback(
      {
        userId: 'user-victim',
        request: badReq,
        provider: 'google',
        code: 'abc',
        state: 'state-token-123456',
        providerError: null,
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(ok.status).toBe('connected');
    expect(ok.clearCookie).toContain('Max-Age=0');
    const upsertArg = mocks.connUpsert.mock.calls[0][0];
    expect(upsertArg.create.credentials).not.toContain('new-access-token');
    expect(JSON.stringify(upsertArg.create.stateJson)).not.toContain('member@example.test');
    expect(mocks.auditCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ action: 'calendar.google.connected' }),
      }),
    );
  });

  it('syncs committed events only, deletes cancelled future events, and never writes studio tables', async () => {
    const now = new Date('2027-01-05T00:00:00.000Z');
    const committed = makeEvent({ id: 'c1', viewerStatus: 'booked' });
    const waitlisted = makeEvent({ id: 'w1', viewerStatus: 'waitlisted' });
    const cancelled = makeEvent({
      id: 'x1',
      status: 'cancelled',
      viewerStatus: 'cancelled',
    });
    const prevState = emptyState('google');
    prevState.items[cancelled.key] = {
      eventKey: cancelled.key,
      kind: 'online',
      uid: cancelled.uid,
      remoteId: 'g-cancelled-1',
      etag: '"e-cancel"',
      status: 'active',
      lastPushedHash: stableEventFingerprint(makeEvent({ id: 'x1' })),
      lastPushedSequence: 0,
      lastPushedTitle: '[Online] Strength session',
      lastPushedStartsAt: cancelled.startsAt,
      lastPushedEndsAt: cancelled.endsAt,
      lastPushedStatus: 'scheduled',
      lastSyncedAt: '2027-01-04T00:00:00.000Z',
    };
    prevState.items['online:past-1'] = {
      eventKey: 'online:past-1',
      kind: 'online',
      uid: 'online-past-1@geezsquad',
      remoteId: 'g-past-1',
      etag: '"e-past"',
      status: 'active',
      lastPushedHash: 'f1:past',
      lastPushedSequence: 0,
      lastPushedTitle: '[Online] Past session',
      lastPushedStartsAt: '2026-12-01T10:00:00.000Z',
      lastPushedEndsAt: '2026-12-01T10:45:00.000Z',
      lastPushedStatus: 'completed',
      lastSyncedAt: '2026-12-01T10:00:00.000Z',
    };

    mocks.connFindUnique.mockResolvedValue(
      makeConnectionRow(
        'u1',
        'google',
        {
          kind: 'oauth',
          accessToken: 'acc-1',
          refreshToken: 'ref-1',
          expiresAt: '2027-01-06T00:00:00.000Z',
          scope: 'calendar.events',
          accountHint: 'u1@example.test',
        },
        prevState,
      ),
    );
    mocks.readCalendarAgenda.mockResolvedValue({
      weekStart: '2027-01-05',
      weekEnd: '2027-04-05',
      timeZone: 'Asia/Kolkata',
      role: 'trainee',
      events: [committed, waitlisted, cancelled],
      truncated: false,
    });

    const deletedUrls: string[] = [];
    const fetchMock = vi.fn().mockImplementation(async (input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET' && input.includes('iCalUID=')) {
        return Response.json({ items: [] });
      }
      if (method === 'POST') {
        return Response.json({
          id: 'g-created-1',
          etag: '"e-new"',
          summary: '[Online] Strength session',
          start: { dateTime: committed.startsAt },
          end: { dateTime: committed.endsAt },
          status: 'confirmed',
        });
      }
      if (method === 'GET' && input.endsWith('/g-cancelled-1')) {
        return Response.json({
          id: 'g-cancelled-1',
          etag: '"e-cancel"',
          summary: '[Online] Strength session',
          start: { dateTime: cancelled.startsAt },
          end: { dateTime: cancelled.endsAt },
          status: 'confirmed',
        });
      }
      if (method === 'DELETE') {
        deletedUrls.push(input);
        expect((init?.headers as Record<string, string>)['If-Match']).toBe('"e-cancel"');
        return new Response(null, { status: 204 });
      }
      throw new Error(`Unexpected fetch: ${method} ${input}`);
    });

    const summary = await runCalendarSync(
      {
        userId: 'u1',
        provider: 'google',
        requestUrl: 'https://geez.example.test/api/calendar/sync',
        now,
      },
      fetchMock as unknown as typeof fetch,
    );
    expect(summary.created).toBe(1);
    expect(summary.deleted).toBe(1);
    expect(summary.conflicts).toHaveLength(0);
    expect(deletedUrls).toHaveLength(1);
    expect(deletedUrls[0]).toContain('g-cancelled-1');

    const persisted = readPersistedState(mocks.connUpdate.mock.calls[0][0], 'u1', 'google');
    expect(persisted.items[waitlisted.key]).toBeUndefined();
    expect(persisted.items['online:past-1'].status).toBe('active');
    expect(persisted.items[cancelled.key].status).toBe('removed');
  });

  it('records remote edit conflict on drift or 412 and respects keep_remote / push_studio resolutions', async () => {
    const now = new Date('2027-01-05T00:00:00.000Z');
    const studioEvent = makeEvent({ id: 'conf-1', title: 'Studio title' });
    const state = emptyState('outlook');
    state.items[studioEvent.key] = {
      eventKey: studioEvent.key,
      kind: 'online',
      uid: studioEvent.uid,
      remoteId: 'ms-evt-1',
      etag: 'W/"ck-1"',
      status: 'active',
      lastPushedHash: stableEventFingerprint(studioEvent),
      lastPushedSequence: 1,
      lastPushedTitle: '[Online] Studio title',
      lastPushedStartsAt: studioEvent.startsAt,
      lastPushedEndsAt: studioEvent.endsAt,
      lastPushedStatus: 'scheduled',
      lastSyncedAt: '2027-01-04T00:00:00.000Z',
    };

    mocks.connFindUnique.mockResolvedValue(
      makeConnectionRow(
        'u1',
        'outlook',
        {
          kind: 'oauth',
          accessToken: 'ms-acc',
          refreshToken: 'ms-ref',
          expiresAt: '2027-01-06T00:00:00.000Z',
          scope: 'Calendars.ReadWrite',
          accountHint: 'coach@example.test',
        },
        state,
      ),
    );
    mocks.readCalendarAgenda.mockResolvedValue({
      weekStart: '2027-01-05',
      weekEnd: '2027-04-05',
      timeZone: 'Asia/Kolkata',
      role: 'coach',
      events: [studioEvent],
      truncated: false,
    });

    const remoteEditedFetch = vi.fn().mockImplementation(async () =>
      Response.json({
        id: 'ms-evt-1',
        changeKey: 'ck-2',
        subject: '[Online] User moved this',
        start: { dateTime: '2027-01-10T12:00:00', timeZone: 'UTC' },
        end: { dateTime: '2027-01-10T12:45:00', timeZone: 'UTC' },
        isCancelled: false,
      }),
    );

    const sync1 = await runCalendarSync(
      {
        userId: 'u1',
        provider: 'outlook',
        requestUrl: 'https://geez.example.test/api/calendar/sync',
        now,
      },
      remoteEditedFetch as unknown as typeof fetch,
    );
    expect(sync1.status).toBe('conflict');
    expect(sync1.conflicts).toHaveLength(1);
    expect(sync1.conflicts[0].kind).toBe('remote_modified');
    expect(sync1.conflicts[0].remoteEtag).toBe('W/"ck-2"');
    expect(remoteEditedFetch).toHaveBeenCalledTimes(1); // No PATCH overwrite!

    // Now simulate keep_remote resolution.
    const conflictPersisted = mocks.connUpdate.mock.calls[0][0].data.stateJson;
    mocks.connFindUnique.mockResolvedValue({
      id: 'conn_test_12345',
      userId: 'u1',
      provider: 'outlook',
      credentials: sealCalendarJson(
        {
          kind: 'oauth',
          accessToken: 'ms-acc',
          refreshToken: 'ms-ref',
          expiresAt: '2027-01-06T00:00:00.000Z',
          scope: 'Calendars.ReadWrite',
          accountHint: 'coach@example.test',
        },
        'credentials',
        'u1',
        'outlook',
      ),
      stateJson: conflictPersisted,
    });
    const keepRes = await runCalendarSync(
      {
        userId: 'u1',
        provider: 'outlook',
        requestUrl: 'https://geez.example.test/api/calendar/sync',
        conflictKey: studioEvent.key,
        resolution: 'keep_remote',
        now,
      },
      remoteEditedFetch as unknown as typeof fetch,
    );
    expect(keepRes.status).toBe('ok');
    expect(keepRes.conflicts).toHaveLength(0);
    const afterKeep = readPersistedState(mocks.connUpdate.mock.calls[1][0], 'u1', 'outlook');
    expect(afterKeep.items[studioEvent.key].ignoredRemoteEtag).toBe('W/"ck-2"');

    // Subsequent sync leaves the kept remote edit untouched.
    mocks.connFindUnique.mockResolvedValue({
      id: 'conn_test_12345',
      userId: 'u1',
      provider: 'outlook',
      credentials: sealCalendarJson(
        {
          kind: 'oauth',
          accessToken: 'ms-acc',
          refreshToken: 'ms-ref',
          expiresAt: '2027-01-06T00:00:00.000Z',
          scope: 'Calendars.ReadWrite',
          accountHint: 'coach@example.test',
        },
        'credentials',
        'u1',
        'outlook',
      ),
      stateJson: mocks.connUpdate.mock.calls[1][0].data.stateJson,
    });
    const resyncAfterKeep = await runCalendarSync(
      {
        userId: 'u1',
        provider: 'outlook',
        requestUrl: 'https://geez.example.test/api/calendar/sync',
        now,
      },
      remoteEditedFetch as unknown as typeof fetch,
    );
    expect(resyncAfterKeep.status).toBe('ok');
    expect(resyncAfterKeep.unchanged).toBe(1);
    expect(resyncAfterKeep.conflicts).toHaveLength(0);
  });

  it('records conflict on 412 Precondition Failed and handles push_studio resolution with If-Match', async () => {
    const now = new Date('2027-01-05T00:00:00.000Z');
    const updatedEvent = makeEvent({ id: 'p412', title: 'Rescheduled studio class' });
    const state = emptyState('google');
    state.items[updatedEvent.key] = {
      eventKey: updatedEvent.key,
      kind: 'online',
      uid: updatedEvent.uid,
      remoteId: 'g-412',
      etag: '"e-old"',
      status: 'active',
      lastPushedHash: stableEventFingerprint(makeEvent({ id: 'p412', title: 'Old title' })),
      lastPushedSequence: 1,
      lastPushedTitle: '[Online] Old title',
      lastPushedStartsAt: updatedEvent.startsAt,
      lastPushedEndsAt: updatedEvent.endsAt,
      lastPushedStatus: 'scheduled',
      lastSyncedAt: '2027-01-04T00:00:00.000Z',
    };
    const connRow = makeConnectionRow(
      'u1',
      'google',
      {
        kind: 'oauth',
        accessToken: 'g-acc',
        refreshToken: 'g-ref',
        expiresAt: '2027-01-06T00:00:00.000Z',
        scope: 'calendar.events',
        accountHint: null,
      },
      state,
    );
    mocks.connFindUnique.mockResolvedValue(connRow);
    mocks.readCalendarAgenda.mockResolvedValue({
      weekStart: '2027-01-05',
      weekEnd: '2027-04-05',
      timeZone: 'Asia/Kolkata',
      role: 'coach',
      events: [updatedEvent],
      truncated: false,
    });

    const raceFetch = vi.fn().mockImplementation(async (_input: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') {
        return Response.json({
          id: 'g-412',
          etag: '"e-old"',
          summary: '[Online] Old title',
          start: { dateTime: updatedEvent.startsAt },
          end: { dateTime: updatedEvent.endsAt },
          status: 'confirmed',
        });
      }
      if (method === 'PATCH') {
        return new Response(null, { status: 412 });
      }
      throw new Error(`Unexpected ${method}`);
    });

    const first = await runCalendarSync(
      {
        userId: 'u1',
        provider: 'google',
        requestUrl: 'https://geez.example.test/api/calendar/sync',
        now,
      },
      raceFetch as unknown as typeof fetch,
    );
    expect(first.status).toBe('conflict');
    expect(first.conflicts).toHaveLength(1);

    const conflictState = mocks.connUpdate.mock.calls[0][0].data.stateJson;
    mocks.connFindUnique.mockResolvedValue({
      id: 'conn_test_12345',
      userId: 'u1',
      provider: 'google',
      credentials: connRow.credentials,
      stateJson: conflictState,
    });
    const pushFetch = vi.fn().mockImplementation(async (_input: string, init?: RequestInit) => {
      expect(init?.method).toBe('PATCH');
      expect((init?.headers as Record<string, string>)['If-Match']).toBe('"e-old"');
      return Response.json({
        id: 'g-412',
        etag: '"e-new"',
        summary: '[Online] Rescheduled studio class',
        start: { dateTime: updatedEvent.startsAt },
        end: { dateTime: updatedEvent.endsAt },
        status: 'confirmed',
      });
    });
    const pushed = await runCalendarSync(
      {
        userId: 'u1',
        provider: 'google',
        requestUrl: 'https://geez.example.test/api/calendar/sync',
        conflictKey: updatedEvent.key,
        resolution: 'push_studio',
        now,
      },
      pushFetch as unknown as typeof fetch,
    );
    expect(pushed.status).toBe('ok');
    expect(pushed.updated).toBe(1);
    expect(pushed.conflicts).toHaveLength(0);
  });

  it('refreshes expired tokens and marks needsReconnect on revoked refresh token', async () => {
    const expiredRow = makeConnectionRow(
      'u1',
      'google',
      {
        kind: 'oauth',
        accessToken: 'old-acc',
        refreshToken: 'revoked-ref',
        expiresAt: '2026-01-01T00:00:00.000Z',
        scope: 'calendar.events',
        accountHint: 'u1@example.test',
      },
      emptyState('google'),
    );
    mocks.connFindUnique.mockResolvedValue(expiredRow);
    const revokedFetch = vi
      .fn()
      .mockResolvedValue(Response.json({ error: 'invalid_grant' }, { status: 400 }));
    await expect(
      runCalendarSync(
        {
          userId: 'u1',
          provider: 'google',
          requestUrl: 'https://geez.example.test/api/calendar/sync',
          now: new Date('2027-01-05T00:00:00.000Z'),
        },
        revokedFetch as unknown as typeof fetch,
      ),
    ).rejects.toMatchObject({ status: 409, code: 'CALENDAR_RECONNECT_REQUIRED' });
    const persisted = readPersistedState(mocks.connUpdate.mock.calls[0][0], 'u1', 'google');
    expect(persisted.needsReconnect).toBe(true);
    expect(persisted.lastSyncStatus).toBe('needs_reconnect');
  });

  it('revokes Google token best-effort and deletes connection row on disconnect', async () => {
    mocks.connFindUnique.mockResolvedValue(
      makeConnectionRow(
        'u1',
        'google',
        {
          kind: 'oauth',
          accessToken: 'acc-1',
          refreshToken: 'ref-1',
          expiresAt: null,
          scope: 'calendar.events',
          accountHint: null,
        },
        emptyState('google'),
      ),
    );
    const revokeFetch = vi.fn().mockResolvedValue(new Response(null, { status: 200 }));
    const res = await disconnectCalendarProvider(
      { userId: 'u1', provider: 'google' },
      revokeFetch as unknown as typeof fetch,
    );
    expect(res).toEqual({ disconnected: true });
    expect(revokeFetch).toHaveBeenCalledWith(
      'https://oauth2.googleapis.com/revoke',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(mocks.connDelete).toHaveBeenCalledWith({ where: { id: 'conn_test_12345' } });
  });
});

describe('Apple revocable ICS feed & route security boundaries', () => {
  it('creates, validates, rotates, and revokes Apple ICS tokens without exposing secrets in connections', async () => {
    const created = await manageAppleIcsFeed({
      userId: 'u1',
      action: 'create',
      requestUrl: 'https://geez.example.test/api/calendar/ics',
      timeZone: 'Asia/Kolkata',
    });
    expect(created.revoked).toBe(false);
    if (created.revoked) return;
    expect(created.feedUrl).toContain('/api/calendar/ics/conn_apple_12345.');
    expect(created.webcalUrl.startsWith('webcal://')).toBe(true);

    const savedData = mocks.connUpsert.mock.calls[0][0].create;
    const rawToken = decodeURIComponent(created.feedUrl.split('/').pop()!);
    const secret = rawToken.split('.')[1];
    expect(savedData.credentials).not.toContain(secret);

    mocks.connFindFirst.mockResolvedValue({
      id: 'conn_apple_12345',
      userId: 'u1',
      credentials: savedData.credentials,
      stateJson: savedData.stateJson,
      user: { emailVerified: true },
    });
    mocks.readCalendarAgenda.mockResolvedValue({
      weekStart: '2027-01-05',
      weekEnd: '2027-04-05',
      timeZone: 'Asia/Kolkata',
      role: 'trainee',
      events: [
        makeEvent({
          id: 'committed-1',
          viewerStatus: 'booked',
          roster: [{ id: 'p1', name: 'Hidden Member Name', status: 'booked' }],
        }),
        makeEvent({ id: 'catalog-1', viewerStatus: null }),
        makeEvent({ id: 'cancel-1', status: 'cancelled', viewerStatus: 'cancelled' }),
      ],
      truncated: false,
    });

    const feed = await renderAppleIcsSubscription({
      rawToken,
      requestUrl: created.feedUrl,
      now: new Date('2027-01-05T00:00:00.000Z'),
    });
    expect(feed.body).toContain('REFRESH-INTERVAL;VALUE=DURATION:PT1H');
    expect(feed.body).toContain('X-PUBLISHED-TTL:PT1H');
    expect(feed.body).toContain('UID:online-committed-1@geezsquad');
    expect(feed.body).toContain('UID:online-cancel-1@geezsquad');
    expect(feed.body).not.toContain('UID:online-catalog-1@geezsquad');
    expect(feed.body).not.toContain('Hidden Member Name');

    // Wrong secret returns 404.
    await expect(
      renderAppleIcsSubscription({
        rawToken: `conn_apple_12345.${'A'.repeat(43)}`,
        requestUrl: created.feedUrl,
      }),
    ).rejects.toMatchObject({ status: 404 });

    // Rotating replaces tokenHash so the original link immediately returns 404.
    mocks.connFindUnique.mockResolvedValue({
      id: 'conn_apple_12345',
      userId: 'u1',
      credentials: savedData.credentials,
      stateJson: savedData.stateJson,
    });
    const rotated = await manageAppleIcsFeed({
      userId: 'u1',
      action: 'rotate',
      requestUrl: 'https://geez.example.test/api/calendar/ics',
      timeZone: 'Asia/Kolkata',
    });
    expect(rotated.revoked).toBe(false);
    if (rotated.revoked) return;
    const rotatedData = mocks.connUpsert.mock.calls[1][0].update;
    mocks.connFindFirst.mockResolvedValue({
      id: 'conn_apple_12345',
      userId: 'u1',
      credentials: rotatedData.credentials,
      stateJson: rotatedData.stateJson,
      user: { emailVerified: true },
    });
    await expect(
      renderAppleIcsSubscription({ rawToken, requestUrl: created.feedUrl }),
    ).rejects.toMatchObject({ status: 404 });
    const rotatedToken = decodeURIComponent(rotated.feedUrl.split('/').pop()!);
    const rotatedFeed = await renderAppleIcsSubscription({
      rawToken: rotatedToken,
      requestUrl: rotated.feedUrl,
    });
    expect(rotatedFeed.body).toContain('BEGIN:VCALENDAR');

    // connections listing never leaks raw token or ciphertext.
    mocks.connFindMany.mockResolvedValue([
      {
        provider: 'apple',
        credentials: savedData.credentials,
        stateJson: savedData.stateJson,
      },
    ]);
    const list = await listCalendarConnections('u1');
    expect(list.apple.connected).toBe(true);
    expect(JSON.stringify(list)).not.toContain(secret);
    expect(JSON.stringify(list)).not.toContain(savedData.credentials);
  });

  it('enforces auth on management routes, 404 on invalid ICS feed requests, and clean headers', async () => {
    mocks.requireUser.mockRejectedValue(new TestApiError(401, 'Please sign in.'));
    expect(
      (await connectionsGet(new Request('https://geez.example.test/api/calendar/connections')))
        .status,
    ).toBe(401);
    expect(
      (
        await oauthStartPost(
          new Request('https://geez.example.test/api/calendar/oauth/start', { method: 'POST' }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await oauthCallbackGet(
          new Request('https://geez.example.test/api/calendar/oauth/callback/google'),
          { params: Promise.resolve({ provider: 'google' }) },
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await syncPost(
          new Request('https://geez.example.test/api/calendar/sync', { method: 'POST' }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await disconnectPost(
          new Request('https://geez.example.test/api/calendar/disconnect', { method: 'POST' }),
        )
      ).status,
    ).toBe(401);
    expect(
      (
        await icsManagePost(
          new Request('https://geez.example.test/api/calendar/ics', { method: 'POST' }),
        )
      ).status,
    ).toBe(401);

    const badProvider = await oauthCallbackGet(
      new Request('https://geez.example.test/api/calendar/oauth/callback/apple'),
      { params: Promise.resolve({ provider: 'apple' }) },
    );
    expect(badProvider.status).toBe(404);

    const invalidFeed = await icsFeedGet(
      new Request('https://geez.example.test/api/calendar/ics/not-valid'),
      { params: Promise.resolve({ token: 'not-valid' }) },
    );
    expect(invalidFeed.status).toBe(404);
    expect(invalidFeed.headers.get('X-Content-Type-Options')).toBe('nosniff');

    mocks.requireUser.mockResolvedValue({ id: 'u1' });
    mocks.readJson.mockResolvedValue({ provider: 'google' });
    delete process.env.GOOGLE_CALENDAR_CLIENT_ID;
    const unconfigured = await oauthStartPost(
      new Request('https://geez.example.test/api/calendar/oauth/start', { method: 'POST' }),
    );
    expect(unconfigured.status).toBe(503);
  });
});
