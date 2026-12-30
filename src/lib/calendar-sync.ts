/**
 * Pure shared helpers, Zod schemas, payload mappers, conflict detection, and RFC 7986
 * subscription feed formatting for Google Calendar, Outlook (Microsoft Graph), and
 * revocable Apple ICS calendar sync. Safe for both server and client bundles.
 */
import { z } from 'zod';
import {
  buildCalendarIcs,
  isValidTimeZone,
  type BuildCalendarIcsOptions,
  type CalendarEvent,
} from './calendar';

export const OAUTH_PROVIDERS = ['google', 'outlook'] as const;
export const CALENDAR_PROVIDERS = ['google', 'outlook', 'apple'] as const;
export type OAuthCalendarProvider = (typeof OAUTH_PROVIDERS)[number];
export type CalendarProvider = (typeof CALENDAR_PROVIDERS)[number];

export const GOOGLE_CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
export const GOOGLE_IDENTITY_SCOPES = 'openid email';
export const MICROSOFT_CALENDAR_SCOPES = 'offline_access Calendars.ReadWrite';
export const MICROSOFT_EXTENDED_PROP_ID =
  'String {6f8c2a1b-4c3d-4e5f-9a1b-2c3d4e5f6a7b} Name geezSquadKey';
export const MICROSOFT_UID_EXTENDED_PROP_ID =
  'String {6f8c2a1b-4c3d-4e5f-9a1b-2c3d4e5f6a7b} Name geezSquadUid';
export const ICS_REFRESH_INTERVAL = 'PT1H';
export const MAX_CALENDAR_CONFLICTS_VIEW = 50;
export const MAX_SYNC_ITEMS_RETAINED = 400;

export const oauthProviderSchema = z.enum(OAUTH_PROVIDERS);
export const calendarProviderSchema = z.enum(CALENDAR_PROVIDERS);

export const oauthStartSchema = z.object({
  provider: oauthProviderSchema,
  timeZone: z.string().refine(isValidTimeZone, 'Choose a valid time zone.').optional(),
});

export const calendarSyncRequestSchema = z
  .object({
    provider: oauthProviderSchema,
    timeZone: z.string().refine(isValidTimeZone, 'Choose a valid time zone.').optional(),
    conflictKey: z.string().min(1).max(120).optional(),
    resolution: z.enum(['push_studio', 'keep_remote']).optional(),
  })
  .refine(
    (value) => (value.conflictKey === undefined) === (value.resolution === undefined),
    'Specify both conflictKey and resolution together.',
  );

export const calendarDisconnectSchema = z.object({
  provider: calendarProviderSchema,
});

export const appleIcsActionSchema = z.object({
  action: z.enum(['create', 'rotate', 'revoke']),
  timeZone: z.string().refine(isValidTimeZone, 'Choose a valid time zone.').optional(),
});

export type ConflictKind = 'remote_modified' | 'remote_cancelled' | 'remote_deleted';

export type CalendarConflict = {
  eventKey: string;
  provider: OAuthCalendarProvider;
  kind: ConflictKind;
  detectedAt: string;
  studioTitle: string;
  studioStartsAt: string;
  studioEndsAt: string;
  studioStatus: string;
  remoteTitle: string | null;
  remoteStartsAt: string | null;
  remoteEndsAt: string | null;
  remoteStatus: string | null;
  remoteEtag: string | null;
  message: string;
};

export type SyncedItemRecord = {
  eventKey: string;
  kind: 'online' | 'physical';
  uid: string;
  remoteId: string | null;
  etag: string | null;
  status: 'active' | 'removed' | 'conflict';
  lastPushedHash: string | null;
  lastPushedSequence: number;
  lastPushedTitle: string;
  lastPushedStartsAt: string;
  lastPushedEndsAt: string;
  lastPushedStatus: string;
  lastSyncedAt: string;
  ignoredRemoteEtag?: string | null;
  ignoredStudioHash?: string | null;
  conflict?: CalendarConflict | null;
};

export type CalendarSyncStatus =
  'idle' | 'ok' | 'partial' | 'conflict' | 'needs_reconnect' | 'error';

export type SealedOAuthSyncState = {
  v: 1;
  provider: OAuthCalendarProvider;
  timeZone: string;
  lastSyncedAt: string | null;
  lastSyncStatus: CalendarSyncStatus;
  lastError: string | null;
  needsReconnect: boolean;
  items: Record<string, SyncedItemRecord>;
};

export type SealedAppleState = {
  v: 1;
  provider: 'apple';
  timeZone: string;
  createdAt: string;
  lastRotatedAt: string;
  lastFetchedAt: string | null;
  fetchCount: number;
};

export type PublicOAuthConnectionView = {
  provider: OAuthCalendarProvider;
  configured: boolean;
  connected: boolean;
  needsReconnect: boolean;
  accountHint: string | null;
  timeZone: string | null;
  lastSyncedAt: string | null;
  lastSyncStatus: CalendarSyncStatus;
  lastError: string | null;
  syncedCount: number;
  removedCount: number;
  conflicts: CalendarConflict[];
};

export type PublicAppleConnectionView = {
  provider: 'apple';
  configured: boolean;
  connected: boolean;
  timeZone: string | null;
  createdAt: string | null;
  lastRotatedAt: string | null;
  lastFetchedAt: string | null;
  fetchCount: number;
};

export type CalendarConnectionsResponse = {
  encryptionConfigured: boolean;
  dedicatedKeyConfigured: boolean;
  oauth: PublicOAuthConnectionView[];
  apple: PublicAppleConnectionView;
};

export type CalendarSyncSummary = {
  provider: OAuthCalendarProvider;
  status: CalendarSyncStatus;
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  conflicts: CalendarConflict[];
  errors: number;
  lastSyncedAt: string;
};

export type RemoteNormalizedEvent = {
  remoteId: string;
  etag: string | null;
  title: string | null;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  cancelled: boolean;
};

const ICS_TOKEN_RE = /^([A-Za-z0-9_-]{8,64})\.([A-Za-z0-9_-]{32,128})$/;

export function parseIcsFeedToken(raw: string): { connectionId: string; secret: string } | null {
  const match = ICS_TOKEN_RE.exec(raw);
  if (!match) return null;
  return { connectionId: match[1], secret: match[2] };
}

export function formatIcsFeedUrls(
  origin: string,
  token: string,
): {
  feedUrl: string;
  webcalUrl: string;
} {
  const url = new URL(`/api/calendar/ics/${encodeURIComponent(token)}`, origin);
  const feedUrl = url.toString();
  const webcalUrl = url.protocol === 'https:' ? feedUrl.replace(/^https:/, 'webcal:') : feedUrl;
  return { feedUrl, webcalUrl };
}

/** True when the viewer is personally committed (hosting, enrolled, or booked). */
export function isCommittedCalendarEvent(event: CalendarEvent): boolean {
  return (
    event.viewerStatus === 'hosting' ||
    event.viewerStatus === 'enrolled' ||
    event.viewerStatus === 'booked'
  );
}

/** True for events that should appear in a personal Apple ICS subscription feed. */
export function isAppleFeedEvent(event: CalendarEvent): boolean {
  if (event.status === 'cancelled' || event.viewerStatus === 'cancelled') {
    return (
      event.viewerStatus === 'hosting' ||
      event.viewerStatus === 'enrolled' ||
      event.viewerStatus === 'booked' ||
      event.viewerStatus === 'cancelled'
    );
  }
  return isCommittedCalendarEvent(event);
}

export function isCancelledCalendarEvent(event: CalendarEvent): boolean {
  return event.status === 'cancelled' || event.viewerStatus === 'cancelled';
}

export function calendarEventSummary(event: CalendarEvent): string {
  return event.kind === 'online' ? `[Online] ${event.title}` : event.title;
}

export function calendarEventDescription(event: CalendarEvent, appOrigin?: string): string {
  const lines = [
    event.kind === 'online' ? 'Online live session' : 'Studio class',
    `Host: ${event.hostName}`,
    `Duration: ${event.duration} min`,
    `Status: ${event.status}`,
  ];
  if (event.viewerStatus) lines.push(`Your status: ${event.viewerStatus}`);
  if (appOrigin) {
    try {
      const path =
        event.kind === 'online'
          ? event.canOpenRoom
            ? `/studio/${encodeURIComponent(event.id)}`
            : '/app?view=sessions'
          : event.canManage
            ? '/app?view=classes'
            : '/app?view=benefits';
      const url = new URL(path, appOrigin);
      if (url.protocol === 'http:' || url.protocol === 'https:') {
        lines.push(`Open in Geez Squad: ${url.toString()}`);
      }
    } catch {
      /* Ignore invalid origin */
    }
  }
  return lines.join('\n');
}

function normalizeIsoInstant(value: string | null | undefined): string {
  if (!value) return '';
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : '';
}

/** Deterministic content string used for detecting whether a studio event changed. */
export function canonicalEventPayload(event: CalendarEvent): string {
  return JSON.stringify({
    summary: calendarEventSummary(event).trim(),
    startsAt: normalizeIsoInstant(event.startsAt),
    endsAt: normalizeIsoInstant(event.endsAt),
    location: event.location.trim(),
    status: isCancelledCalendarEvent(event) ? 'cancelled' : 'confirmed',
  });
}

/** Fast non-cryptographic SHA-like? No — FNV-1a? We pass Web Crypto / node hash separately or deterministic string fingerprint. */
export function stableEventFingerprint(event: CalendarEvent): string {
  // Deterministic dual-32-bit FNV-1a digest over the canonical JSON (pure, zero Node import).
  const text = canonicalEventPayload(event);
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `f1:${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function buildGoogleCalendarEventBody(event: CalendarEvent, appOrigin?: string) {
  return {
    iCalUID: event.uid,
    summary: calendarEventSummary(event),
    description: calendarEventDescription(event, appOrigin),
    location: event.location,
    status: 'confirmed' as const,
    start: { dateTime: normalizeIsoInstant(event.startsAt), timeZone: 'UTC' },
    end: { dateTime: normalizeIsoInstant(event.endsAt), timeZone: 'UTC' },
    extendedProperties: {
      private: {
        geezSquadSource: 'geez-squad',
        geezSquadKey: event.key,
        geezSquadUid: event.uid,
      },
    },
  };
}

function toGraphUtcDateTime(value: string): string {
  return normalizeIsoInstant(value)
    .replace(/\.000Z$/, '')
    .replace(/Z$/, '');
}

export function buildOutlookCalendarEventBody(
  event: CalendarEvent,
  options: { transactionId?: string; appOrigin?: string } = {},
) {
  return {
    subject: calendarEventSummary(event),
    body: {
      contentType: 'Text' as const,
      content: calendarEventDescription(event, options.appOrigin),
    },
    location: { displayName: event.location },
    start: { dateTime: toGraphUtcDateTime(event.startsAt), timeZone: 'UTC' },
    end: { dateTime: toGraphUtcDateTime(event.endsAt), timeZone: 'UTC' },
    showAs: 'busy' as const,
    ...(options.transactionId ? { transactionId: options.transactionId } : {}),
    singleValueExtendedProperties: [
      { id: MICROSOFT_EXTENDED_PROP_ID, value: event.key },
      { id: MICROSOFT_UID_EXTENDED_PROP_ID, value: event.uid },
    ],
  };
}

export function parseGoogleRemoteEvent(raw: Record<string, unknown>): RemoteNormalizedEvent {
  const start = raw.start as { dateTime?: string; date?: string } | undefined;
  const end = raw.end as { dateTime?: string; date?: string } | undefined;
  return {
    remoteId: typeof raw.id === 'string' ? raw.id : '',
    etag: typeof raw.etag === 'string' ? raw.etag : null,
    title: typeof raw.summary === 'string' ? raw.summary : null,
    startsAt: start?.dateTime ? normalizeIsoInstant(start.dateTime) : (start?.date ?? null),
    endsAt: end?.dateTime ? normalizeIsoInstant(end.dateTime) : (end?.date ?? null),
    location: typeof raw.location === 'string' ? raw.location : null,
    cancelled: raw.status === 'cancelled',
  };
}

function parseGraphDateTime(value?: { dateTime?: string; timeZone?: string }): string | null {
  if (!value?.dateTime) return null;
  const raw = value.dateTime.trim();
  if (!raw) return null;
  if (value.timeZone === 'UTC' && !/(Z|[+-]\d{2}:\d{2})$/.test(raw)) {
    return normalizeIsoInstant(`${raw}Z`);
  }
  return normalizeIsoInstant(raw) || raw;
}

export function parseOutlookRemoteEvent(raw: Record<string, unknown>): RemoteNormalizedEvent {
  const start = raw.start as { dateTime?: string; timeZone?: string } | undefined;
  const end = raw.end as { dateTime?: string; timeZone?: string } | undefined;
  const location = raw.location as { displayName?: string } | undefined;
  const etag =
    typeof raw['@odata.etag'] === 'string'
      ? raw['@odata.etag']
      : typeof raw.changeKey === 'string'
        ? `W/"${raw.changeKey}"`
        : null;
  return {
    remoteId: typeof raw.id === 'string' ? raw.id : '',
    etag,
    title: typeof raw.subject === 'string' ? raw.subject : null,
    startsAt: parseGraphDateTime(start),
    endsAt: parseGraphDateTime(end),
    location: typeof location?.displayName === 'string' ? location.displayName : null,
    cancelled: raw.isCancelled === true,
  };
}

/**
 * Compares a remote event's normalized core fields with our last-pushed state to detect
 * edits made outside Geez Squad (even if a provider omits or rotates weak ETags).
 */
export function hasRemoteDrift(
  saved: Pick<
    SyncedItemRecord,
    'etag' | 'lastPushedTitle' | 'lastPushedStartsAt' | 'lastPushedEndsAt'
  >,
  remote: RemoteNormalizedEvent,
): boolean {
  if (remote.cancelled) return true;
  if (saved.etag && remote.etag && saved.etag === remote.etag) return false;
  const remoteTitle = (remote.title ?? '').trim();
  const remoteStart = normalizeIsoInstant(remote.startsAt);
  const remoteEnd = normalizeIsoInstant(remote.endsAt);
  return (
    remoteTitle !== saved.lastPushedTitle.trim() ||
    remoteStart !== normalizeIsoInstant(saved.lastPushedStartsAt) ||
    remoteEnd !== normalizeIsoInstant(saved.lastPushedEndsAt)
  );
}

/**
 * Wraps the existing RFC 5545 generator with RFC 7986 `REFRESH-INTERVAL` and legacy
 * `X-PUBLISHED-TTL` headers so Apple Calendar refreshes subscribed feeds cleanly.
 */
export function buildSubscriptionIcs(
  events: readonly CalendarEvent[],
  options: BuildCalendarIcsOptions = {},
): string {
  const base = buildCalendarIcs(events, options);
  const refreshLines = [
    `REFRESH-INTERVAL;VALUE=DURATION:${ICS_REFRESH_INTERVAL}`,
    `X-PUBLISHED-TTL:${ICS_REFRESH_INTERVAL}`,
  ].join('\r\n');
  return base.replace('METHOD:PUBLISH\r\n', `METHOD:PUBLISH\r\n${refreshLines}\r\n`);
}

export function emptyOAuthSyncState(
  provider: OAuthCalendarProvider,
  timeZone: string,
): SealedOAuthSyncState {
  return {
    v: 1,
    provider,
    timeZone,
    lastSyncedAt: null,
    lastSyncStatus: 'idle',
    lastError: null,
    needsReconnect: false,
    items: {},
  };
}

/** Keeps state bounded while never dropping future sessions or unresolved conflicts. */
export function pruneSyncItems(
  items: Record<string, SyncedItemRecord>,
  now: Date,
): Record<string, SyncedItemRecord> {
  const cutoffMs = now.getTime() - 30 * 86_400_000;
  const entries = Object.entries(items);
  const kept = entries.filter(([, item]) => {
    if (item.status === 'conflict') return true;
    if (item.status === 'active') return true;
    const endMs = Date.parse(item.lastPushedEndsAt);
    return !Number.isFinite(endMs) || endMs >= cutoffMs;
  });
  if (kept.length <= MAX_SYNC_ITEMS_RETAINED) {
    return Object.fromEntries(kept);
  }
  kept.sort(([, a], [, b]) => {
    if (a.status === 'conflict' && b.status !== 'conflict') return -1;
    if (b.status === 'conflict' && a.status !== 'conflict') return 1;
    return Date.parse(b.lastSyncedAt) - Date.parse(a.lastSyncedAt);
  });
  return Object.fromEntries(kept.slice(0, MAX_SYNC_ITEMS_RETAINED));
}
