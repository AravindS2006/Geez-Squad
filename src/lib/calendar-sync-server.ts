/**
 * Server-only calendar sync orchestrator for Google Calendar v3, Microsoft Graph
 * (Outlook) v1.0, and revocable Apple Calendar ICS subscriptions.
 *
 * Security & data guarantees:
 * - Credentials and sync state are encrypted at rest with AES-256-GCM bound to user+provider.
 * - OAuth uses Authorization Code + PKCE (S256) with an encrypted HttpOnly SameSite=Lax cookie.
 * - Apple ICS tokens use CSPRNG secrets stored only as keyed HMAC-SHA256 digests.
 * - Sync NEVER mutates studio classes, live sessions, enrollments, or bookings.
 * - Remote edits or `412 Precondition Failed` responses are recorded as explicit conflicts.
 */
import 'server-only';
import { db } from './db';
import { emailPolicy } from './auth';
import { ApiError, rateLimit } from './security';
import { allowedOrigins } from './origins';
import { redactText } from './redact';
import { readCalendarAgenda } from './calendar-server';
import { STUDIO_ZONE } from './studio-time';
import {
  createPkcePair,
  generateRandomToken,
  hashIcsSecret,
  isCalendarEncryptionConfigured,
  safeEqualStrings,
  sealCalendarJson,
  sealOAuthHandshake,
  unsealCalendarJson,
  unsealOAuthHandshake,
  usingDedicatedCalendarKey,
  verifyIcsSecret,
} from './calendar-crypto';
import {
  buildGoogleCalendarEventBody,
  buildOutlookCalendarEventBody,
  buildSubscriptionIcs,
  calendarEventSummary,
  emptyOAuthSyncState,
  formatIcsFeedUrls,
  GOOGLE_CALENDAR_SCOPE,
  GOOGLE_IDENTITY_SCOPES,
  hasRemoteDrift,
  isAppleFeedEvent,
  isCancelledCalendarEvent,
  isCommittedCalendarEvent,
  MICROSOFT_CALENDAR_SCOPES,
  MICROSOFT_EXTENDED_PROP_ID,
  parseGoogleRemoteEvent,
  parseIcsFeedToken,
  parseOutlookRemoteEvent,
  pruneSyncItems,
  stableEventFingerprint,
  type CalendarConflict,
  type CalendarConnectionsResponse,
  type CalendarProvider,
  type CalendarSyncSummary,
  type OAuthCalendarProvider,
  type PublicAppleConnectionView,
  type PublicOAuthConnectionView,
  type RemoteNormalizedEvent,
  type SealedAppleState,
  type SealedOAuthSyncState,
  type SyncedItemRecord,
} from './calendar-sync';
import type { CalendarEvent } from './calendar';

type FetchLike = typeof fetch;

type OAuthCredentials = {
  kind: 'oauth';
  accessToken: string;
  refreshToken: string | null;
  expiresAt: string | null;
  scope: string;
  accountHint: string | null;
};

type AppleCredentials = {
  kind: 'apple_ics';
  tokenHash: string;
  createdAt: string;
  lastRotatedAt: string;
};

type OAuthHandshakeEnvelope = {
  v: 1;
  userId: string;
  provider: OAuthCalendarProvider;
  state: string;
  codeVerifier: string;
  timeZone: string;
  expiresAt: number;
};

type ProviderConfig = {
  clientId: string;
  clientSecret: string;
  tenantId?: string;
};

type SealedStateJson = {
  v: 1;
  sealed: string;
};

const TENANT_RE = /^[A-Za-z0-9.-]{2,80}$/;
const TOKEN_REFRESH_SKEW_MS = 120_000;
const HANDSHAKE_TTL_MS = 10 * 60_000;
const PROVIDER_TIMEOUT_MS = 12_000;

function readProviderConfig(provider: OAuthCalendarProvider): ProviderConfig | null {
  if (provider === 'google') {
    const clientId = process.env.GOOGLE_CALENDAR_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CALENDAR_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) return null;
    return { clientId, clientSecret };
  }
  const clientId = process.env.MICROSOFT_CALENDAR_CLIENT_ID?.trim();
  const clientSecret = process.env.MICROSOFT_CALENDAR_CLIENT_SECRET?.trim();
  const rawTenant = process.env.MICROSOFT_CALENDAR_TENANT_ID?.trim() || 'common';
  if (!clientId || !clientSecret || !TENANT_RE.test(rawTenant)) return null;
  return { clientId, clientSecret, tenantId: rawTenant };
}

export function isOAuthProviderConfigured(provider: OAuthCalendarProvider): boolean {
  return isCalendarEncryptionConfigured() && Boolean(readProviderConfig(provider));
}

export function appBaseOrigin(requestUrl: string): string {
  return allowedOrigins(process.env, requestUrl)[0];
}

export function oauthCallbackUrl(requestUrl: string, provider: OAuthCalendarProvider): string {
  const origin = appBaseOrigin(requestUrl);
  return `${origin}/api/calendar/oauth/callback/${provider}`;
}

export function oauthHandshakeCookieName(origin: string, provider: OAuthCalendarProvider): string {
  const base = `geez_cal_oauth_${provider}`;
  return origin.startsWith('https://') ? `__Host-${base}` : base;
}

function readCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export function buildClearHandshakeCookie(origin: string, provider: OAuthCalendarProvider): string {
  const name = oauthHandshakeCookieName(origin, provider);
  const secure = origin.startsWith('https://') ? '; Secure' : '';
  return `${name}=; Path=${origin.startsWith('https://') ? '/' : `/api/calendar/oauth/callback/${provider}`}; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

function wrapSealedState(sealed: string): SealedStateJson {
  return { v: 1, sealed };
}

function unwrapSealedState(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  const candidate = value as { v?: unknown; sealed?: unknown };
  return candidate.v === 1 && typeof candidate.sealed === 'string' ? candidate.sealed : null;
}

function loadOAuthState(
  userId: string,
  provider: OAuthCalendarProvider,
  rawStateJson: unknown,
  fallbackZone: string,
): SealedOAuthSyncState {
  const sealed = unwrapSealedState(rawStateJson);
  if (!sealed) return emptyOAuthSyncState(provider, fallbackZone);
  try {
    return unsealCalendarJson<SealedOAuthSyncState>(sealed, 'state', userId, provider);
  } catch {
    return emptyOAuthSyncState(provider, fallbackZone);
  }
}

function loadAppleState(userId: string, rawStateJson: unknown): SealedAppleState | null {
  const sealed = unwrapSealedState(rawStateJson);
  if (!sealed) return null;
  try {
    return unsealCalendarJson<SealedAppleState>(sealed, 'state', userId, 'apple');
  } catch {
    return null;
  }
}

function saveOAuthState(
  userId: string,
  provider: OAuthCalendarProvider,
  state: SealedOAuthSyncState,
) {
  return wrapSealedState(sealCalendarJson(state, 'state', userId, provider));
}

function saveAppleState(userId: string, state: SealedAppleState) {
  return wrapSealedState(sealCalendarJson(state, 'state', userId, 'apple'));
}

function saveCredentials(
  userId: string,
  provider: CalendarProvider,
  credentials: OAuthCredentials | AppleCredentials,
) {
  return sealCalendarJson(credentials, 'credentials', userId, provider);
}

function loadCredentials<T extends OAuthCredentials | AppleCredentials>(
  userId: string,
  provider: CalendarProvider,
  encrypted: string,
): T {
  return unsealCalendarJson<T>(encrypted, 'credentials', userId, provider);
}

function fetchWithTimeout(fetchImpl: FetchLike, url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  return fetchImpl(url, { ...init, signal: controller.signal }).finally(() => clearTimeout(timer));
}

export function createOAuthStartHandshake(params: {
  userId: string;
  provider: OAuthCalendarProvider;
  requestUrl: string;
  timeZone?: string;
}): { authorizeUrl: string; setCookie: string } {
  const config = readProviderConfig(params.provider);
  if (!isCalendarEncryptionConfigured() || !config) {
    throw new ApiError(
      503,
      `${params.provider === 'google' ? 'Google Calendar' : 'Outlook'} sync is not configured yet.`,
      'CALENDAR_PROVIDER_NOT_CONFIGURED',
    );
  }
  const origin = appBaseOrigin(params.requestUrl);
  const redirectUri = oauthCallbackUrl(params.requestUrl, params.provider);
  const state = generateRandomToken(24);
  const { verifier, challenge } = createPkcePair();
  const envelope: OAuthHandshakeEnvelope = {
    v: 1,
    userId: params.userId,
    provider: params.provider,
    state,
    codeVerifier: verifier,
    timeZone: params.timeZone ?? STUDIO_ZONE,
    expiresAt: Date.now() + HANDSHAKE_TTL_MS,
  };
  const sealedCookie = sealOAuthHandshake(envelope, params.provider);
  const cookieName = oauthHandshakeCookieName(origin, params.provider);
  const isHttps = origin.startsWith('https://');
  const cookiePath = isHttps ? '/' : `/api/calendar/oauth/callback/${params.provider}`;
  const secure = isHttps ? '; Secure' : '';
  const setCookie = `${cookieName}=${encodeURIComponent(sealedCookie)}; Path=${cookiePath}; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(HANDSHAKE_TTL_MS / 1000)}${secure}`;

  if (params.provider === 'google') {
    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', config.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', `${GOOGLE_CALENDAR_SCOPE} ${GOOGLE_IDENTITY_SCOPES}`);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');
    authUrl.searchParams.set('include_granted_scopes', 'false');
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('code_challenge', challenge);
    authUrl.searchParams.set('code_challenge_method', 'S256');
    return { authorizeUrl: authUrl.toString(), setCookie };
  }

  const tenant = config.tenantId ?? 'common';
  const authUrl = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
  authUrl.searchParams.set('client_id', config.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('response_mode', 'query');
  authUrl.searchParams.set('scope', MICROSOFT_CALENDAR_SCOPES);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  return { authorizeUrl: authUrl.toString(), setCookie };
}

async function exchangeOAuthCode(params: {
  provider: OAuthCalendarProvider;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  config: ProviderConfig;
  fetchImpl: FetchLike;
}): Promise<OAuthCredentials> {
  const tokenUrl =
    params.provider === 'google'
      ? 'https://oauth2.googleapis.com/token'
      : `https://login.microsoftonline.com/${params.config.tenantId ?? 'common'}/oauth2/v2.0/token`;
  const form = new URLSearchParams({
    client_id: params.config.clientId,
    client_secret: params.config.clientSecret,
    grant_type: 'authorization_code',
    code: params.code,
    code_verifier: params.codeVerifier,
    redirect_uri: params.redirectUri,
  });
  const response = await fetchWithTimeout(params.fetchImpl, tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  if (!response.ok) {
    throw new ApiError(502, 'The calendar provider rejected the authorization code.');
  }
  const payload = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!payload.access_token || typeof payload.access_token !== 'string') {
    throw new ApiError(502, 'The calendar provider did not return an access token.');
  }
  const expiresAt =
    typeof payload.expires_in === 'number' && Number.isFinite(payload.expires_in)
      ? new Date(Date.now() + payload.expires_in * 1000).toISOString()
      : null;
  const accountHint = await fetchAccountHint(
    params.provider,
    payload.access_token,
    params.fetchImpl,
  );
  return {
    kind: 'oauth',
    accessToken: payload.access_token,
    refreshToken: typeof payload.refresh_token === 'string' ? payload.refresh_token : null,
    expiresAt,
    scope: typeof payload.scope === 'string' ? payload.scope : '',
    accountHint,
  };
}

async function fetchAccountHint(
  provider: OAuthCalendarProvider,
  accessToken: string,
  fetchImpl: FetchLike,
): Promise<string | null> {
  try {
    if (provider === 'google') {
      const res = await fetchWithTimeout(
        fetchImpl,
        'https://openidconnect.googleapis.com/v1/userinfo',
        { headers: { Authorization: `Bearer ${accessToken}` } },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { email?: string };
      return typeof data.email === 'string' ? data.email.slice(0, 120) : null;
    }
    const res = await fetchWithTimeout(
      fetchImpl,
      'https://graph.microsoft.com/v1.0/me/calendar?$select=id,name,owner',
      { headers: { Authorization: `Bearer ${accessToken}` } },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { owner?: { address?: string; name?: string } };
    const hint = data.owner?.address || data.owner?.name;
    return typeof hint === 'string' ? hint.slice(0, 120) : null;
  } catch {
    return null;
  }
}

export async function completeOAuthCallback(
  params: {
    userId: string;
    request: Request;
    provider: OAuthCalendarProvider;
    code: string | null;
    state: string | null;
    providerError: string | null;
  },
  fetchImpl: FetchLike = fetch,
): Promise<{
  status: 'connected' | 'denied' | 'invalid_state' | 'provider_error';
  clearCookie: string;
}> {
  const origin = appBaseOrigin(params.request.url);
  const clearCookie = buildClearHandshakeCookie(origin, params.provider);
  if (params.providerError) {
    return { status: 'denied', clearCookie };
  }
  const cookieRaw = readCookieValue(
    params.request.headers.get('cookie'),
    oauthHandshakeCookieName(origin, params.provider),
  );
  if (!cookieRaw || !params.state || !params.code) {
    return { status: 'invalid_state', clearCookie };
  }
  let envelope: OAuthHandshakeEnvelope;
  try {
    envelope = unsealOAuthHandshake<OAuthHandshakeEnvelope>(cookieRaw, params.provider);
  } catch {
    return { status: 'invalid_state', clearCookie };
  }
  if (
    envelope.v !== 1 ||
    envelope.provider !== params.provider ||
    envelope.userId !== params.userId ||
    !safeEqualStrings(envelope.state, params.state) ||
    !Number.isFinite(envelope.expiresAt) ||
    Date.now() > envelope.expiresAt
  ) {
    return { status: 'invalid_state', clearCookie };
  }

  const config = readProviderConfig(params.provider);
  if (!config) {
    return { status: 'provider_error', clearCookie };
  }

  let credentials: OAuthCredentials;
  try {
    credentials = await exchangeOAuthCode({
      provider: params.provider,
      code: params.code,
      codeVerifier: envelope.codeVerifier,
      redirectUri: oauthCallbackUrl(params.request.url, params.provider),
      config,
      fetchImpl,
    });
  } catch {
    return { status: 'provider_error', clearCookie };
  }

  const existing = await db.calendarConnection.findUnique({
    where: { userId_provider: { userId: params.userId, provider: params.provider } },
  });
  const previousState = existing
    ? loadOAuthState(params.userId, params.provider, existing.stateJson, envelope.timeZone)
    : emptyOAuthSyncState(params.provider, envelope.timeZone);

  // Preserve previous refresh token only if the provider omitted a fresh one on reconnect.
  if (!credentials.refreshToken && existing) {
    try {
      const prevCreds = loadCredentials<OAuthCredentials>(
        params.userId,
        params.provider,
        existing.credentials,
      );
      if (prevCreds.kind === 'oauth' && prevCreds.refreshToken) {
        credentials.refreshToken = prevCreds.refreshToken;
      }
    } catch {
      /* Ignore unreadable legacy credentials */
    }
  }

  const nextState: SealedOAuthSyncState = {
    ...previousState,
    timeZone: envelope.timeZone,
    needsReconnect: false,
    lastError: null,
    lastSyncStatus:
      previousState.lastSyncStatus === 'needs_reconnect' ? 'idle' : previousState.lastSyncStatus,
  };

  await db.$transaction(async (tx) => {
    const row = await tx.calendarConnection.upsert({
      where: { userId_provider: { userId: params.userId, provider: params.provider } },
      create: {
        userId: params.userId,
        provider: params.provider,
        credentials: saveCredentials(params.userId, params.provider, credentials),
        stateJson: saveOAuthState(params.userId, params.provider, nextState),
      },
      update: {
        credentials: saveCredentials(params.userId, params.provider, credentials),
        stateJson: saveOAuthState(params.userId, params.provider, nextState),
      },
      select: { id: true },
    });
    await tx.auditEvent.create({
      data: {
        actorId: params.userId,
        targetId: row.id,
        action: `calendar.${params.provider}.connected`,
      },
    });
  });

  return { status: 'connected', clearCookie };
}

class ReconnectRequiredError extends Error {
  constructor(message = 'Reconnect your calendar account to continue syncing.') {
    super(message);
    this.name = 'ReconnectRequiredError';
  }
}

class PreconditionConflictError extends Error {
  constructor() {
    super('Remote calendar event changed before update.');
    this.name = 'PreconditionConflictError';
  }
}

async function refreshOAuthToken(params: {
  provider: OAuthCalendarProvider;
  credentials: OAuthCredentials;
  config: ProviderConfig;
  fetchImpl: FetchLike;
}): Promise<OAuthCredentials> {
  if (!params.credentials.refreshToken) {
    throw new ReconnectRequiredError();
  }
  const tokenUrl =
    params.provider === 'google'
      ? 'https://oauth2.googleapis.com/token'
      : `https://login.microsoftonline.com/${params.config.tenantId ?? 'common'}/oauth2/v2.0/token`;
  const form = new URLSearchParams({
    client_id: params.config.clientId,
    client_secret: params.config.clientSecret,
    grant_type: 'refresh_token',
    refresh_token: params.credentials.refreshToken,
  });
  if (params.provider === 'outlook') {
    form.set('scope', MICROSOFT_CALENDAR_SCOPES);
  }
  const res = await fetchWithTimeout(params.fetchImpl, tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
  });
  if (res.status === 400 || res.status === 401) {
    throw new ReconnectRequiredError();
  }
  if (!res.ok) {
    throw new Error(`Token refresh failed (${res.status}).`);
  }
  const data = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    scope?: string;
  };
  if (!data.access_token) {
    throw new ReconnectRequiredError();
  }
  return {
    ...params.credentials,
    accessToken: data.access_token,
    refreshToken:
      typeof data.refresh_token === 'string' && data.refresh_token
        ? data.refresh_token
        : params.credentials.refreshToken,
    expiresAt:
      typeof data.expires_in === 'number' && Number.isFinite(data.expires_in)
        ? new Date(Date.now() + data.expires_in * 1000).toISOString()
        : null,
    scope: typeof data.scope === 'string' ? data.scope : params.credentials.scope,
  };
}

function isTokenExpiring(creds: OAuthCredentials, now: Date): boolean {
  if (!creds.expiresAt) return false;
  const ms = Date.parse(creds.expiresAt);
  return Number.isFinite(ms) && ms - now.getTime() <= TOKEN_REFRESH_SKEW_MS;
}

type ProviderEventAdapter = {
  findByEvent(event: CalendarEvent): Promise<RemoteNormalizedEvent | null>;
  getEvent(remoteId: string): Promise<RemoteNormalizedEvent | null>;
  createEvent(event: CalendarEvent, transactionId: string): Promise<RemoteNormalizedEvent>;
  updateEvent(
    remoteId: string,
    event: CalendarEvent,
    ifMatch: string | null,
  ): Promise<RemoteNormalizedEvent>;
  deleteEvent(remoteId: string, ifMatch: string | null): Promise<'deleted' | 'gone'>;
};

function createGoogleAdapter(
  accessToken: string,
  appOrigin: string,
  fetchImpl: FetchLike,
): ProviderEventAdapter {
  const base = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  };
  const checkAuth = (status: number) => {
    if (status === 401) throw new ReconnectRequiredError();
  };
  return {
    async findByEvent(event) {
      const url = `${base}?iCalUID=${encodeURIComponent(event.uid)}&showDeleted=true&maxResults=5`;
      const res = await fetchWithTimeout(fetchImpl, url, { headers: authHeaders });
      checkAuth(res.status);
      if (!res.ok) throw new Error(`Google Calendar lookup failed (${res.status}).`);
      const data = (await res.json()) as { items?: Record<string, unknown>[] };
      const match = data.items?.find((item) => {
        const priv = (item.extendedProperties as { private?: Record<string, string> } | undefined)
          ?.private;
        return priv?.geezSquadKey === event.key || item.iCalUID === event.uid;
      });
      return match ? parseGoogleRemoteEvent(match) : null;
    },
    async getEvent(remoteId) {
      const res = await fetchWithTimeout(fetchImpl, `${base}/${encodeURIComponent(remoteId)}`, {
        headers: authHeaders,
      });
      checkAuth(res.status);
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new Error(`Google Calendar read failed (${res.status}).`);
      return parseGoogleRemoteEvent((await res.json()) as Record<string, unknown>);
    },
    async createEvent(event) {
      const res = await fetchWithTimeout(fetchImpl, `${base}?sendUpdates=none`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(buildGoogleCalendarEventBody(event, appOrigin)),
      });
      checkAuth(res.status);
      if (res.status === 409) {
        const existing = await this.findByEvent(event);
        if (existing && !existing.cancelled) return existing;
        if (existing && existing.cancelled && existing.remoteId) {
          return this.updateEvent(existing.remoteId, event, existing.etag);
        }
      }
      if (!res.ok) throw new Error(`Google Calendar create failed (${res.status}).`);
      return parseGoogleRemoteEvent((await res.json()) as Record<string, unknown>);
    },
    async updateEvent(remoteId, event, ifMatch) {
      const headers: Record<string, string> = { ...authHeaders };
      if (ifMatch) headers['If-Match'] = ifMatch;
      const res = await fetchWithTimeout(
        fetchImpl,
        `${base}/${encodeURIComponent(remoteId)}?sendUpdates=none`,
        {
          method: 'PATCH',
          headers,
          body: JSON.stringify(buildGoogleCalendarEventBody(event, appOrigin)),
        },
      );
      checkAuth(res.status);
      if (res.status === 412) throw new PreconditionConflictError();
      if (res.status === 404 || res.status === 410) throw new PreconditionConflictError();
      if (!res.ok) throw new Error(`Google Calendar update failed (${res.status}).`);
      return parseGoogleRemoteEvent((await res.json()) as Record<string, unknown>);
    },
    async deleteEvent(remoteId, ifMatch) {
      const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
      if (ifMatch) headers['If-Match'] = ifMatch;
      const res = await fetchWithTimeout(
        fetchImpl,
        `${base}/${encodeURIComponent(remoteId)}?sendUpdates=none`,
        { method: 'DELETE', headers },
      );
      checkAuth(res.status);
      if (res.status === 404 || res.status === 410) return 'gone';
      if (res.status === 412) throw new PreconditionConflictError();
      if (!res.ok) throw new Error(`Google Calendar delete failed (${res.status}).`);
      return 'deleted';
    },
  };
}

function createOutlookAdapter(
  accessToken: string,
  appOrigin: string,
  fetchImpl: FetchLike,
): ProviderEventAdapter {
  const base = 'https://graph.microsoft.com/v1.0/me/events';
  const authHeaders = {
    Authorization: `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
    Prefer: 'outlook.timezone="UTC"',
  };
  const checkAuth = (status: number) => {
    if (status === 401) throw new ReconnectRequiredError();
  };
  return {
    async findByEvent(event) {
      const safeKey = event.key.replace(/'/g, "''");
      const filter = encodeURIComponent(
        `singleValueExtendedProperties/Any(ep: ep/id eq '${MICROSOFT_EXTENDED_PROP_ID}' and ep/value eq '${safeKey}')`,
      );
      const res = await fetchWithTimeout(
        fetchImpl,
        `${base}?$filter=${filter}&$select=id,subject,start,end,location,isCancelled,changeKey&$top=5`,
        { headers: authHeaders },
      );
      checkAuth(res.status);
      if (!res.ok) throw new Error(`Outlook lookup failed (${res.status}).`);
      const data = (await res.json()) as { value?: Record<string, unknown>[] };
      return data.value?.[0] ? parseOutlookRemoteEvent(data.value[0]) : null;
    },
    async getEvent(remoteId) {
      const res = await fetchWithTimeout(
        fetchImpl,
        `${base}/${encodeURIComponent(remoteId)}?$select=id,subject,start,end,location,isCancelled,changeKey`,
        { headers: authHeaders },
      );
      checkAuth(res.status);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`Outlook read failed (${res.status}).`);
      return parseOutlookRemoteEvent((await res.json()) as Record<string, unknown>);
    },
    async createEvent(event, transactionId) {
      const res = await fetchWithTimeout(fetchImpl, base, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(buildOutlookCalendarEventBody(event, { transactionId, appOrigin })),
      });
      checkAuth(res.status);
      if (!res.ok) throw new Error(`Outlook create failed (${res.status}).`);
      return parseOutlookRemoteEvent((await res.json()) as Record<string, unknown>);
    },
    async updateEvent(remoteId, event, ifMatch) {
      const headers: Record<string, string> = { ...authHeaders };
      if (ifMatch) headers['If-Match'] = ifMatch;
      const res = await fetchWithTimeout(fetchImpl, `${base}/${encodeURIComponent(remoteId)}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify(buildOutlookCalendarEventBody(event, { appOrigin })),
      });
      checkAuth(res.status);
      if (res.status === 412 || res.status === 404) throw new PreconditionConflictError();
      if (!res.ok) throw new Error(`Outlook update failed (${res.status}).`);
      return parseOutlookRemoteEvent((await res.json()) as Record<string, unknown>);
    },
    async deleteEvent(remoteId, ifMatch) {
      const headers: Record<string, string> = { Authorization: `Bearer ${accessToken}` };
      if (ifMatch) headers['If-Match'] = ifMatch;
      const res = await fetchWithTimeout(fetchImpl, `${base}/${encodeURIComponent(remoteId)}`, {
        method: 'DELETE',
        headers,
      });
      checkAuth(res.status);
      if (res.status === 404) return 'gone';
      if (res.status === 412) throw new PreconditionConflictError();
      if (!res.ok) throw new Error(`Outlook delete failed (${res.status}).`);
      return 'deleted';
    },
  };
}

function makeConflict(
  provider: OAuthCalendarProvider,
  kind: CalendarConflict['kind'],
  event: Pick<CalendarEvent, 'key' | 'title' | 'startsAt' | 'endsAt' | 'status'> | SyncedItemRecord,
  remote: RemoteNormalizedEvent | null,
  now: Date,
  message: string,
): CalendarConflict {
  const studioTitle = 'title' in event ? event.title : event.lastPushedTitle;
  const studioStartsAt = 'startsAt' in event ? event.startsAt : event.lastPushedStartsAt;
  const studioEndsAt = 'endsAt' in event ? event.endsAt : event.lastPushedEndsAt;
  const studioStatus = 'key' in event ? event.status : event.lastPushedStatus;
  const eventKey = 'key' in event ? event.key : event.eventKey;
  return {
    eventKey,
    provider,
    kind,
    detectedAt: now.toISOString(),
    studioTitle,
    studioStartsAt,
    studioEndsAt,
    studioStatus,
    remoteTitle: remote?.title ?? null,
    remoteStartsAt: remote?.startsAt ?? null,
    remoteEndsAt: remote?.endsAt ?? null,
    remoteStatus: remote ? (remote.cancelled ? 'cancelled' : 'confirmed') : 'deleted',
    remoteEtag: remote?.etag ?? null,
    message,
  };
}

function makeSyncedItem(
  event: CalendarEvent,
  remote: RemoteNormalizedEvent,
  hash: string,
  now: Date,
): SyncedItemRecord {
  return {
    eventKey: event.key,
    kind: event.kind,
    uid: event.uid,
    remoteId: remote.remoteId,
    etag: remote.etag,
    status: 'active',
    lastPushedHash: hash,
    lastPushedSequence: event.sequence,
    lastPushedTitle: calendarEventSummary(event),
    lastPushedStartsAt: event.startsAt,
    lastPushedEndsAt: event.endsAt,
    lastPushedStatus: event.status,
    lastSyncedAt: now.toISOString(),
    ignoredRemoteEtag: null,
    ignoredStudioHash: null,
    conflict: null,
  };
}

export async function listCalendarConnections(
  userId: string,
): Promise<CalendarConnectionsResponse> {
  const encryptionConfigured = isCalendarEncryptionConfigured();
  const dedicatedKeyConfigured = usingDedicatedCalendarKey();
  const rows = await db.calendarConnection.findMany({
    where: { userId },
    select: { provider: true, credentials: true, stateJson: true },
  });
  const byProvider = new Map(rows.map((row) => [row.provider, row]));

  const oauth: PublicOAuthConnectionView[] = (['google', 'outlook'] as const).map((provider) => {
    const row = byProvider.get(provider);
    const configured = isOAuthProviderConfigured(provider);
    if (!row || !encryptionConfigured) {
      return {
        provider,
        configured,
        connected: false,
        needsReconnect: false,
        accountHint: null,
        timeZone: null,
        lastSyncedAt: null,
        lastSyncStatus: 'idle',
        lastError: null,
        syncedCount: 0,
        removedCount: 0,
        conflicts: [],
      };
    }
    let accountHint: string | null = null;
    try {
      const creds = loadCredentials<OAuthCredentials>(userId, provider, row.credentials);
      accountHint = creds.kind === 'oauth' ? creds.accountHint : null;
    } catch {
      accountHint = null;
    }
    const state = loadOAuthState(userId, provider, row.stateJson, STUDIO_ZONE);
    const items = Object.values(state.items);
    const conflicts = items
      .filter((item) => item.status === 'conflict' && item.conflict)
      .map((item) => item.conflict as CalendarConflict);
    return {
      provider,
      configured,
      connected: true,
      needsReconnect: state.needsReconnect,
      accountHint,
      timeZone: state.timeZone,
      lastSyncedAt: state.lastSyncedAt,
      lastSyncStatus: state.lastSyncStatus,
      lastError: state.lastError,
      syncedCount: items.filter((item) => item.status === 'active').length,
      removedCount: items.filter((item) => item.status === 'removed').length,
      conflicts,
    };
  });

  const appleRow = byProvider.get('apple');
  const appleState =
    appleRow && encryptionConfigured ? loadAppleState(userId, appleRow.stateJson) : null;
  const apple: PublicAppleConnectionView = {
    provider: 'apple',
    configured: encryptionConfigured,
    connected: Boolean(appleRow && appleState),
    timeZone: appleState?.timeZone ?? null,
    createdAt: appleState?.createdAt ?? null,
    lastRotatedAt: appleState?.lastRotatedAt ?? null,
    lastFetchedAt: appleState?.lastFetchedAt ?? null,
    fetchCount: appleState?.fetchCount ?? 0,
  };

  return { encryptionConfigured, dedicatedKeyConfigured, oauth, apple };
}

export async function runCalendarSync(
  params: {
    userId: string;
    provider: OAuthCalendarProvider;
    requestUrl: string;
    timeZone?: string;
    conflictKey?: string;
    resolution?: 'push_studio' | 'keep_remote';
    now?: Date;
  },
  fetchImpl: FetchLike = fetch,
): Promise<CalendarSyncSummary> {
  const now = params.now ?? new Date();
  const config = readProviderConfig(params.provider);
  if (!isCalendarEncryptionConfigured() || !config) {
    throw new ApiError(
      503,
      `${params.provider === 'google' ? 'Google Calendar' : 'Outlook'} sync is not configured yet.`,
      'CALENDAR_PROVIDER_NOT_CONFIGURED',
    );
  }
  const connection = await db.calendarConnection.findUnique({
    where: { userId_provider: { userId: params.userId, provider: params.provider } },
  });
  if (!connection) {
    throw new ApiError(404, 'This calendar provider is not connected.');
  }

  let credentials: OAuthCredentials;
  try {
    credentials = loadCredentials<OAuthCredentials>(
      params.userId,
      params.provider,
      connection.credentials,
    );
  } catch {
    throw new ApiError(
      500,
      'Saved calendar credentials could not be decrypted. Reconnect to continue.',
    );
  }

  const state = loadOAuthState(
    params.userId,
    params.provider,
    connection.stateJson,
    params.timeZone ?? STUDIO_ZONE,
  );
  if (params.timeZone) state.timeZone = params.timeZone;

  const markNeedsReconnect = async (message: string) => {
    state.needsReconnect = true;
    state.lastSyncStatus = 'needs_reconnect';
    state.lastError = redactText(message, 160);
    await db.calendarConnection.update({
      where: { id: connection.id },
      data: {
        stateJson: saveOAuthState(params.userId, params.provider, state),
      },
    });
  };

  if (isTokenExpiring(credentials, now)) {
    try {
      credentials = await refreshOAuthToken({
        provider: params.provider,
        credentials,
        config,
        fetchImpl,
      });
    } catch (err) {
      if (err instanceof ReconnectRequiredError) {
        await markNeedsReconnect(err.message);
        throw new ApiError(409, err.message, 'CALENDAR_RECONNECT_REQUIRED');
      }
      throw new ApiError(502, 'Could not refresh the calendar access token. Please retry.');
    }
  }

  const appOrigin = appBaseOrigin(params.requestUrl);
  const adapter =
    params.provider === 'google'
      ? createGoogleAdapter(credentials.accessToken, appOrigin, fetchImpl)
      : createOutlookAdapter(credentials.accessToken, appOrigin, fetchImpl);

  const agenda = await readCalendarAgenda(params.userId, {
    scope: 'upcoming',
    timeZone: state.timeZone,
    now,
  });

  const committedActive = new Map<string, CalendarEvent>();
  const explicitlyCancelled = new Map<string, CalendarEvent>();
  for (const event of agenda.events) {
    if (isCancelledCalendarEvent(event)) {
      explicitlyCancelled.set(event.key, event);
    } else if (isCommittedCalendarEvent(event)) {
      committedActive.set(event.key, event);
    }
  }

  let created = 0;
  let updated = 0;
  let deleted = 0;
  let unchanged = 0;
  let errors = 0;

  try {
    if (params.conflictKey && params.resolution) {
      const existing = state.items[params.conflictKey];
      if (!existing || existing.status !== 'conflict' || !existing.conflict) {
        throw new ApiError(404, 'That sync conflict is no longer open.');
      }
      const studioEvent = committedActive.get(params.conflictKey);
      if (params.resolution === 'keep_remote') {
        state.items[params.conflictKey] = {
          ...existing,
          status: existing.conflict.kind === 'remote_deleted' ? 'removed' : 'active',
          etag: existing.conflict.remoteEtag ?? existing.etag,
          ignoredRemoteEtag: existing.conflict.remoteEtag ?? existing.etag,
          ignoredStudioHash: studioEvent ? stableEventFingerprint(studioEvent) : null,
          conflict: null,
          lastSyncedAt: now.toISOString(),
        };
        unchanged += 1;
      } else {
        // Explicit user choice: push Geez Squad's current version to the external calendar.
        const reviewedEtag = existing.conflict.remoteEtag ?? existing.etag;
        if (studioEvent) {
          const hash = stableEventFingerprint(studioEvent);
          let remote: RemoteNormalizedEvent;
          if (!existing.remoteId || existing.conflict.kind === 'remote_deleted') {
            remote = await adapter.createEvent(
              studioEvent,
              `geez-${connection.id}-${studioEvent.key}`,
            );
            created += 1;
          } else {
            try {
              remote = await adapter.updateEvent(existing.remoteId, studioEvent, reviewedEtag);
              updated += 1;
            } catch (err) {
              if (err instanceof PreconditionConflictError) {
                const fresh = await adapter.getEvent(existing.remoteId);
                state.items[params.conflictKey] = {
                  ...existing,
                  status: 'conflict',
                  conflict: makeConflict(
                    params.provider,
                    fresh?.cancelled
                      ? 'remote_cancelled'
                      : fresh
                        ? 'remote_modified'
                        : 'remote_deleted',
                    studioEvent,
                    fresh,
                    now,
                    'The external calendar changed again before your choice was saved. Review and retry.',
                  ),
                };
                throw new ApiError(
                  409,
                  'The external calendar event changed again. Review the updated conflict and retry.',
                  'CALENDAR_CONFLICT_UPDATED',
                );
              }
              throw err;
            }
          }
          state.items[params.conflictKey] = makeSyncedItem(studioEvent, remote, hash, now);
        } else {
          // Studio event is cancelled or no longer committed -> delete remote if untouched.
          if (existing.remoteId && existing.conflict.kind !== 'remote_deleted') {
            try {
              await adapter.deleteEvent(existing.remoteId, reviewedEtag);
              deleted += 1;
            } catch (err) {
              if (err instanceof PreconditionConflictError) {
                const fresh = await adapter.getEvent(existing.remoteId);
                state.items[params.conflictKey] = {
                  ...existing,
                  status: 'conflict',
                  conflict: makeConflict(
                    params.provider,
                    fresh?.cancelled
                      ? 'remote_cancelled'
                      : fresh
                        ? 'remote_modified'
                        : 'remote_deleted',
                    existing,
                    fresh,
                    now,
                    'The external calendar changed again before removal. Review and retry.',
                  ),
                };
                throw new ApiError(
                  409,
                  'The external calendar event changed again. Review the updated conflict and retry.',
                  'CALENDAR_CONFLICT_UPDATED',
                );
              }
              throw err;
            }
          }
          state.items[params.conflictKey] = {
            ...existing,
            status: 'removed',
            conflict: null,
            lastSyncedAt: now.toISOString(),
          };
        }
      }
      await db.auditEvent.create({
        data: {
          actorId: params.userId,
          targetId: connection.id,
          action: `calendar.${params.provider}.conflictResolved`,
          detailsJson: { resolution: params.resolution, eventKey: params.conflictKey },
        },
      });
    } else {
      // 1. Reconcile active committed studio events.
      for (const event of committedActive.values()) {
        const hash = stableEventFingerprint(event);
        const existing = state.items[event.key];
        try {
          if (!existing || existing.status === 'removed' || !existing.remoteId) {
            const found = await adapter.findByEvent(event);
            if (found && found.remoteId) {
              if (found.cancelled) {
                state.items[event.key] = {
                  eventKey: event.key,
                  kind: event.kind,
                  uid: event.uid,
                  remoteId: found.remoteId,
                  etag: found.etag,
                  status: 'conflict',
                  lastPushedHash: hash,
                  lastPushedSequence: event.sequence,
                  lastPushedTitle: calendarEventSummary(event),
                  lastPushedStartsAt: event.startsAt,
                  lastPushedEndsAt: event.endsAt,
                  lastPushedStatus: event.status,
                  lastSyncedAt: now.toISOString(),
                  conflict: makeConflict(
                    params.provider,
                    'remote_cancelled',
                    event,
                    found,
                    now,
                    'This event was cancelled in your external calendar. Geez Squad kept your studio schedule unchanged.',
                  ),
                };
                continue;
              }
              const remote = await adapter.updateEvent(found.remoteId, event, found.etag);
              state.items[event.key] = makeSyncedItem(event, remote, hash, now);
              updated += 1;
            } else {
              const remote = await adapter.createEvent(event, `geez-${connection.id}-${event.key}`);
              state.items[event.key] = makeSyncedItem(event, remote, hash, now);
              created += 1;
            }
            continue;
          }

          if (existing.status === 'conflict') {
            unchanged += 1;
            continue;
          }

          const remote = await adapter.getEvent(existing.remoteId);
          if (!remote) {
            state.items[event.key] = {
              ...existing,
              status: 'conflict',
              conflict: makeConflict(
                params.provider,
                'remote_deleted',
                event,
                null,
                now,
                'This event was deleted in your external calendar. Geez Squad did not change your studio booking.',
              ),
            };
            continue;
          }

          if (
            existing.ignoredRemoteEtag &&
            remote.etag === existing.ignoredRemoteEtag &&
            existing.ignoredStudioHash === hash
          ) {
            unchanged += 1;
            continue;
          }

          if (remote.cancelled) {
            state.items[event.key] = {
              ...existing,
              status: 'conflict',
              conflict: makeConflict(
                params.provider,
                'remote_cancelled',
                event,
                remote,
                now,
                'This event was cancelled in your external calendar. Choose whether to restore it or keep it removed.',
              ),
            };
            continue;
          }

          if (hasRemoteDrift(existing, remote)) {
            state.items[event.key] = {
              ...existing,
              status: 'conflict',
              conflict: makeConflict(
                params.provider,
                'remote_modified',
                event,
                remote,
                now,
                'This event was edited in your external calendar. Choose which version to keep; studio schedules are never overwritten.',
              ),
            };
            continue;
          }

          if (existing.lastPushedHash !== hash) {
            try {
              const patched = await adapter.updateEvent(
                existing.remoteId,
                event,
                remote.etag ?? existing.etag,
              );
              state.items[event.key] = makeSyncedItem(event, patched, hash, now);
              updated += 1;
            } catch (err) {
              if (err instanceof PreconditionConflictError) {
                const fresh = await adapter.getEvent(existing.remoteId);
                state.items[event.key] = {
                  ...existing,
                  status: 'conflict',
                  conflict: makeConflict(
                    params.provider,
                    fresh?.cancelled
                      ? 'remote_cancelled'
                      : fresh
                        ? 'remote_modified'
                        : 'remote_deleted',
                    event,
                    fresh,
                    now,
                    'This event changed in your external calendar during sync. Review both versions.',
                  ),
                };
              } else {
                throw err;
              }
            }
          } else {
            state.items[event.key] = {
              ...existing,
              etag: remote.etag ?? existing.etag,
              lastSyncedAt: now.toISOString(),
            };
            unchanged += 1;
          }
        } catch (err) {
          if (err instanceof ReconnectRequiredError) throw err;
          errors += 1;
        }
      }

      // 2. Reconcile cancelled or no-longer-committed future synced events.
      for (const existing of Object.values(state.items)) {
        if (existing.status !== 'active' || committedActive.has(existing.eventKey)) continue;
        const cancelledEvent = explicitlyCancelled.get(existing.eventKey);
        const endMs = Date.parse(existing.lastPushedEndsAt);
        const isFutureOrActive = Number.isFinite(endMs) && endMs > now.getTime();
        if (!cancelledEvent && !isFutureOrActive) {
          // Never delete past historical events from the user's calendar.
          continue;
        }
        if (!existing.remoteId) {
          state.items[existing.eventKey] = {
            ...existing,
            status: 'removed',
            lastSyncedAt: now.toISOString(),
          };
          continue;
        }
        try {
          const remote = await adapter.getEvent(existing.remoteId);
          if (!remote || remote.cancelled) {
            state.items[existing.eventKey] = {
              ...existing,
              status: 'removed',
              conflict: null,
              lastSyncedAt: now.toISOString(),
            };
            deleted += 1;
            continue;
          }
          if (hasRemoteDrift(existing, remote)) {
            state.items[existing.eventKey] = {
              ...existing,
              status: 'conflict',
              conflict: makeConflict(
                params.provider,
                'remote_modified',
                cancelledEvent ?? existing,
                remote,
                now,
                'This cancelled studio session was edited in your external calendar. Confirm before deleting it.',
              ),
            };
            continue;
          }
          try {
            await adapter.deleteEvent(existing.remoteId, remote.etag ?? existing.etag);
            state.items[existing.eventKey] = {
              ...existing,
              status: 'removed',
              conflict: null,
              lastSyncedAt: now.toISOString(),
            };
            deleted += 1;
          } catch (err) {
            if (err instanceof PreconditionConflictError) {
              const fresh = await adapter.getEvent(existing.remoteId);
              state.items[existing.eventKey] = {
                ...existing,
                status: 'conflict',
                conflict: makeConflict(
                  params.provider,
                  fresh?.cancelled
                    ? 'remote_cancelled'
                    : fresh
                      ? 'remote_modified'
                      : 'remote_deleted',
                  cancelledEvent ?? existing,
                  fresh,
                  now,
                  'The external event changed before cancellation could be applied.',
                ),
              };
            } else {
              throw err;
            }
          }
        } catch (err) {
          if (err instanceof ReconnectRequiredError) throw err;
          errors += 1;
        }
      }
    }
  } catch (err) {
    if (err instanceof ReconnectRequiredError) {
      await markNeedsReconnect(err.message);
      throw new ApiError(409, err.message, 'CALENDAR_RECONNECT_REQUIRED');
    }
    if (err instanceof ApiError) {
      state.items = pruneSyncItems(state.items, now);
      await db.calendarConnection.update({
        where: { id: connection.id },
        data: {
          credentials: saveCredentials(params.userId, params.provider, credentials),
          stateJson: saveOAuthState(params.userId, params.provider, state),
        },
      });
      throw err;
    }
    state.lastSyncStatus = 'error';
    state.lastError = redactText(err instanceof Error ? err.message : 'Calendar sync failed.', 160);
    await db.calendarConnection.update({
      where: { id: connection.id },
      data: {
        credentials: saveCredentials(params.userId, params.provider, credentials),
        stateJson: saveOAuthState(params.userId, params.provider, state),
      },
    });
    throw new ApiError(502, 'Calendar sync could not complete. Please retry.');
  }

  state.items = pruneSyncItems(state.items, now);
  const conflicts = Object.values(state.items)
    .filter((item) => item.status === 'conflict' && item.conflict)
    .map((item) => item.conflict as CalendarConflict);

  state.lastSyncedAt = now.toISOString();
  state.needsReconnect = false;
  state.lastSyncStatus = conflicts.length > 0 ? 'conflict' : errors > 0 ? 'partial' : 'ok';
  state.lastError =
    errors > 0 ? `${errors} event${errors === 1 ? '' : 's'} could not be synced.` : null;

  await db.calendarConnection.update({
    where: { id: connection.id },
    data: {
      credentials: saveCredentials(params.userId, params.provider, credentials),
      stateJson: saveOAuthState(params.userId, params.provider, state),
    },
  });

  return {
    provider: params.provider,
    status: state.lastSyncStatus,
    created,
    updated,
    deleted,
    unchanged,
    conflicts,
    errors,
    lastSyncedAt: state.lastSyncedAt,
  };
}

export async function disconnectCalendarProvider(
  params: { userId: string; provider: CalendarProvider },
  fetchImpl: FetchLike = fetch,
): Promise<{ disconnected: boolean }> {
  const existing = await db.calendarConnection.findUnique({
    where: { userId_provider: { userId: params.userId, provider: params.provider } },
  });
  if (!existing) return { disconnected: false };

  // Google supports RFC 7009 token revocation. Failures never block local disconnection.
  if (params.provider === 'google' && isCalendarEncryptionConfigured()) {
    try {
      const creds = loadCredentials<OAuthCredentials>(
        params.userId,
        'google',
        existing.credentials,
      );
      const tokenToRevoke = creds.refreshToken || creds.accessToken;
      if (tokenToRevoke) {
        await fetchWithTimeout(fetchImpl, 'https://oauth2.googleapis.com/revoke', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token: tokenToRevoke }).toString(),
        }).catch(() => null);
      }
    } catch {
      /* Ignore decryption/revoke errors so user can always disconnect */
    }
  }

  await db.$transaction(async (tx) => {
    await tx.calendarConnection.delete({ where: { id: existing.id } });
    await tx.auditEvent.create({
      data: {
        actorId: params.userId,
        targetId: existing.id,
        action: `calendar.${params.provider}.disconnected`,
      },
    });
  });
  return { disconnected: true };
}

export async function manageAppleIcsFeed(params: {
  userId: string;
  action: 'create' | 'rotate' | 'revoke';
  requestUrl: string;
  timeZone?: string;
  now?: Date;
}): Promise<
  | { revoked: true }
  | {
      revoked: false;
      feedUrl: string;
      webcalUrl: string;
      timeZone: string;
      createdAt: string;
      lastRotatedAt: string;
    }
> {
  const now = params.now ?? new Date();
  if (params.action === 'revoke') {
    await disconnectCalendarProvider({ userId: params.userId, provider: 'apple' });
    return { revoked: true };
  }
  if (!isCalendarEncryptionConfigured()) {
    throw new ApiError(
      503,
      'Calendar feed encryption is not configured yet.',
      'CALENDAR_ENCRYPTION_REQUIRED',
    );
  }
  const timeZone = params.timeZone ?? STUDIO_ZONE;
  const secret = generateRandomToken(32);
  const tokenHash = hashIcsSecret(secret);
  const nowIso = now.toISOString();

  const existing = await db.calendarConnection.findUnique({
    where: { userId_provider: { userId: params.userId, provider: 'apple' } },
  });
  const previousState = existing ? loadAppleState(params.userId, existing.stateJson) : null;
  const createdAt = params.action === 'rotate' && previousState ? previousState.createdAt : nowIso;
  const nextCredentials: AppleCredentials = {
    kind: 'apple_ics',
    tokenHash,
    createdAt,
    lastRotatedAt: nowIso,
  };
  const nextState: SealedAppleState = {
    v: 1,
    provider: 'apple',
    timeZone,
    createdAt,
    lastRotatedAt: nowIso,
    lastFetchedAt: params.action === 'rotate' && previousState ? previousState.lastFetchedAt : null,
    fetchCount: params.action === 'rotate' && previousState ? previousState.fetchCount : 0,
  };

  const saved = await db.$transaction(async (tx) => {
    const row = await tx.calendarConnection.upsert({
      where: { userId_provider: { userId: params.userId, provider: 'apple' } },
      create: {
        userId: params.userId,
        provider: 'apple',
        credentials: saveCredentials(params.userId, 'apple', nextCredentials),
        stateJson: saveAppleState(params.userId, nextState),
      },
      update: {
        credentials: saveCredentials(params.userId, 'apple', nextCredentials),
        stateJson: saveAppleState(params.userId, nextState),
      },
      select: { id: true },
    });
    await tx.auditEvent.create({
      data: {
        actorId: params.userId,
        targetId: row.id,
        action: params.action === 'rotate' ? 'calendar.apple.rotated' : 'calendar.apple.created',
      },
    });
    return row;
  });

  const fullToken = `${saved.id}.${secret}`;
  const origin = appBaseOrigin(params.requestUrl);
  const { feedUrl, webcalUrl } = formatIcsFeedUrls(origin, fullToken);
  return {
    revoked: false,
    feedUrl,
    webcalUrl,
    timeZone,
    createdAt,
    lastRotatedAt: nowIso,
  };
}

export async function renderAppleIcsSubscription(params: {
  rawToken: string;
  requestUrl: string;
  overrideTimeZone?: string;
  now?: Date;
}): Promise<{ body: string; connectionId: string }> {
  const now = params.now ?? new Date();
  const parsed = parseIcsFeedToken(params.rawToken);
  if (!parsed || !isCalendarEncryptionConfigured()) {
    throw new ApiError(404, 'Not found.');
  }
  const connection = await db.calendarConnection.findFirst({
    where: { id: parsed.connectionId, provider: 'apple' },
    select: {
      id: true,
      userId: true,
      credentials: true,
      stateJson: true,
      user: { select: { emailVerified: true } },
    },
  });
  if (!connection) {
    throw new ApiError(404, 'Not found.');
  }
  await rateLimit(connection.id, 'calendar-ics-feed', 30);
  if (emailPolicy.requireVerification && !connection.user.emailVerified) {
    throw new ApiError(404, 'Not found.');
  }
  let creds: AppleCredentials;
  try {
    creds = loadCredentials<AppleCredentials>(connection.userId, 'apple', connection.credentials);
  } catch {
    throw new ApiError(404, 'Not found.');
  }
  if (creds.kind !== 'apple_ics' || !verifyIcsSecret(parsed.secret, creds.tokenHash)) {
    throw new ApiError(404, 'Not found.');
  }

  const state = loadAppleState(connection.userId, connection.stateJson);
  const timeZone = params.overrideTimeZone ?? state?.timeZone ?? STUDIO_ZONE;
  const agenda = await readCalendarAgenda(connection.userId, {
    scope: 'upcoming',
    timeZone,
    now,
  });
  const feedEvents = agenda.events.filter(isAppleFeedEvent);
  const body = buildSubscriptionIcs(feedEvents, {
    calendarName: 'Geez Squad schedule',
    timeZone,
    now,
    appOrigin: appBaseOrigin(params.requestUrl),
  });

  if (state) {
    const nextState: SealedAppleState = {
      ...state,
      lastFetchedAt: now.toISOString(),
      fetchCount: state.fetchCount + 1,
    };
    await db.calendarConnection
      .update({
        where: { id: connection.id },
        data: { stateJson: saveAppleState(connection.userId, nextState) },
      })
      .catch(() => null);
  }

  return { body, connectionId: connection.id };
}
