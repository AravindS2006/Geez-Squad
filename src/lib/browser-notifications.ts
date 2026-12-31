import type { WorkspaceData } from './types';

export type BrowserNotificationPermission = 'default' | 'granted' | 'denied' | 'unsupported';
export type BrowserNotificationStatus = 'enabled' | 'off' | 'blocked' | 'unsupported';

export type BrowserNotificationPrefs = {
  enabled: boolean;
  sessions: boolean;
  updates: boolean;
  optedInAt: number | null;
};

export type BrowserNotificationEnvironment = {
  supported: boolean;
  permission: BrowserNotificationPermission;
  hasServiceWorker: boolean;
  secureContext: boolean;
  iosRequiresInstall: boolean;
  unsupportedReason: string | null;
};

export type BrowserNotificationCandidate = {
  id: string;
  dedupeIds: string[];
  tag: string;
  title: string;
  body: string;
  url: string;
  kind: 'session-live' | 'session-soon' | 'help-requested' | 'check-in' | 'plan-assigned';
};

export type NotificationDeliveryResult = {
  shown: boolean;
  via?: 'service-worker' | 'window';
  reason?:
    'not-granted' | 'unavailable' | 'service-worker-required' | 'show-failed' | 'unsupported-env';
};

export type NotificationStorageLike = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
};

export type NotificationRuntime = {
  window?: {
    isSecureContext?: boolean;
    Notification?: {
      permission: NotificationPermission;
      requestPermission?: (
        callback?: (permission: NotificationPermission) => void,
      ) => Promise<NotificationPermission> | void;
      new (
        title: string,
        options?: NotificationOptions,
      ): { onclick: ((event: Event) => void) | null; close?: () => void };
    };
    matchMedia?: (query: string) => { matches: boolean };
    focus?: () => void;
  };
  navigator?: {
    userAgent?: string;
    platform?: string;
    maxTouchPoints?: number;
    standalone?: boolean;
    serviceWorker?: {
      getRegistration?: (scriptURL?: string) => Promise<ServiceWorkerRegistration | undefined>;
      ready?: Promise<ServiceWorkerRegistration>;
    };
  };
  onNavigate?: (url: string) => void;
  swTimeoutMs?: number;
};

export const NOTIFICATION_SOON_WINDOW_MS = 15 * 60 * 1000;
export const NOTIFICATION_RECENT_CHECK_IN_MS = 24 * 60 * 60 * 1000;
export const NOTIFICATION_DEDUPE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const NOTIFICATION_MAX_SEEN_IDS = 200;
export const NOTIFICATION_ICON_URL = '/pwa/icon-192.png';

const PREFS_KEY_PREFIX = 'geez-squad:notifications:prefs:v1:';
const SEEN_KEY_PREFIX = 'geez-squad:notifications:seen:v1:';

const memoryPrefs = new Map<string, BrowserNotificationPrefs>();
const memorySeen = new Map<string, Record<string, number>>();

export function defaultNotificationPrefs(): BrowserNotificationPrefs {
  return {
    enabled: false,
    sessions: true,
    updates: true,
    optedInAt: null,
  };
}

/** Opaque 32-bit FNV-1a digest so raw member or session IDs are not stored directly. */
export function opaqueNotificationKey(value: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

/** Allow only same-origin /app or /demo navigation targets from notifications. */
export function safeNotificationUrl(value: string | null | undefined, fallback = '/app'): string {
  const safeFallback = fallback === '/demo' ? '/demo' : '/app';
  if (!value || typeof value !== 'string') return safeFallback;
  const trimmed = value.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return safeFallback;
  }
  try {
    const parsed = new URL(trimmed, 'https://geez-squad.local');
    if (parsed.origin !== 'https://geez-squad.local') return safeFallback;
    const path = parsed.pathname;
    const allowed =
      path === '/app' || path.startsWith('/app/') || path === '/demo' || path.startsWith('/demo/');
    if (!allowed) return safeFallback;
    return `${path}${parsed.search}${parsed.hash}`;
  } catch {
    return safeFallback;
  }
}

function resolveRuntime(runtime?: NotificationRuntime): NotificationRuntime {
  return {
    window: typeof window === 'undefined' ? undefined : (window as NotificationRuntime['window']),
    navigator:
      typeof navigator === 'undefined'
        ? undefined
        : (navigator as NotificationRuntime['navigator']),
    ...runtime,
  };
}

function isIosBrowserTab(
  nav?: NotificationRuntime['navigator'],
  win?: NotificationRuntime['window'],
) {
  if (!nav) return false;
  const ua = nav.userAgent ?? '';
  const platform = nav.platform ?? '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) || (platform === 'MacIntel' && (nav.maxTouchPoints ?? 0) > 1);
  if (!isIos) return false;
  const standalone =
    nav.standalone === true || Boolean(win?.matchMedia?.('(display-mode: standalone)').matches);
  return !standalone;
}

export function detectNotificationEnvironment(
  runtime?: NotificationRuntime,
): BrowserNotificationEnvironment {
  const { window: win, navigator: nav } = resolveRuntime(runtime);
  const secureContext = win?.isSecureContext !== false;
  const hasServiceWorker = Boolean(nav?.serviceWorker);
  const iosRequiresInstall = isIosBrowserTab(nav, win);
  const notificationApi = win?.Notification;

  if (!win) {
    return {
      supported: false,
      permission: 'unsupported',
      hasServiceWorker: false,
      secureContext: false,
      iosRequiresInstall: false,
      unsupportedReason: 'Browser notifications are only available in a browser.',
    };
  }
  if (!secureContext) {
    return {
      supported: false,
      permission: 'unsupported',
      hasServiceWorker,
      secureContext: false,
      iosRequiresInstall,
      unsupportedReason: 'Browser notifications require a secure HTTPS connection.',
    };
  }
  if (!notificationApi) {
    return {
      supported: false,
      permission: 'unsupported',
      hasServiceWorker,
      secureContext,
      iosRequiresInstall,
      unsupportedReason: iosRequiresInstall
        ? 'On iPhone or iPad, add Geez Squad to your Home Screen first to turn on notifications.'
        : 'This browser does not support web notifications.',
    };
  }
  return {
    supported: true,
    permission: notificationApi.permission ?? 'default',
    hasServiceWorker,
    secureContext,
    iosRequiresInstall,
    unsupportedReason: null,
  };
}

export function getBrowserNotificationStatus(
  env: Pick<BrowserNotificationEnvironment, 'supported' | 'permission'>,
  prefs: Pick<BrowserNotificationPrefs, 'enabled'>,
): BrowserNotificationStatus {
  if (!env.supported) return 'unsupported';
  if (env.permission === 'denied') return 'blocked';
  if (env.permission === 'granted' && prefs.enabled) return 'enabled';
  return 'off';
}

function getStorage(storage?: NotificationStorageLike | null): NotificationStorageLike | null {
  if (storage !== undefined) return storage;
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readNotificationPrefs(
  userId: string,
  storage?: NotificationStorageLike | null,
): BrowserNotificationPrefs {
  const key = `${PREFS_KEY_PREFIX}${opaqueNotificationKey(userId)}`;
  const target = getStorage(storage);
  if (target) {
    try {
      const raw = target.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<BrowserNotificationPrefs>;
        const next: BrowserNotificationPrefs = {
          enabled: parsed.enabled === true,
          sessions: parsed.sessions !== false,
          updates: parsed.updates !== false,
          optedInAt:
            typeof parsed.optedInAt === 'number' && Number.isFinite(parsed.optedInAt)
              ? parsed.optedInAt
              : null,
        };
        memoryPrefs.set(key, next);
        return next;
      }
    } catch {
      /* Storage unavailable or malformed; use in-memory fallback. */
    }
  }
  return memoryPrefs.get(key) ?? defaultNotificationPrefs();
}

export function writeNotificationPrefs(
  userId: string,
  prefs: BrowserNotificationPrefs,
  storage?: NotificationStorageLike | null,
): void {
  const key = `${PREFS_KEY_PREFIX}${opaqueNotificationKey(userId)}`;
  const clean: BrowserNotificationPrefs = {
    enabled: Boolean(prefs.enabled),
    sessions: Boolean(prefs.sessions),
    updates: Boolean(prefs.updates),
    optedInAt:
      typeof prefs.optedInAt === 'number' && Number.isFinite(prefs.optedInAt)
        ? prefs.optedInAt
        : null,
  };
  memoryPrefs.set(key, clean);
  const target = getStorage(storage);
  if (!target) return;
  try {
    target.setItem(key, JSON.stringify(clean));
  } catch {
    /* Keep in-memory state for this tab when storage is blocked or full. */
  }
}

function pruneSeenMap(entries: Record<string, number>, now: number): Record<string, number> {
  const valid = Object.entries(entries)
    .filter(
      ([id, seenAt]) =>
        typeof id === 'string' &&
        id.length > 0 &&
        typeof seenAt === 'number' &&
        Number.isFinite(seenAt) &&
        now - seenAt <= NOTIFICATION_DEDUPE_TTL_MS,
    )
    .sort((a, b) => b[1] - a[1])
    .slice(0, NOTIFICATION_MAX_SEEN_IDS);
  return Object.fromEntries(valid);
}

export function readSeenNotificationIds(
  userId: string,
  now = Date.now(),
  storage?: NotificationStorageLike | null,
): Record<string, number> {
  const key = `${SEEN_KEY_PREFIX}${opaqueNotificationKey(userId)}`;
  const target = getStorage(storage);
  if (target) {
    try {
      const raw = target.getItem(key);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const pruned = pruneSeenMap(parsed as Record<string, number>, now);
          memorySeen.set(key, pruned);
          return pruned;
        }
      }
    } catch {
      /* Fall back to in-memory dedupe. */
    }
  }
  return pruneSeenMap(memorySeen.get(key) ?? {}, now);
}

export function markNotificationIdsSeen(
  userId: string,
  ids: string[],
  now = Date.now(),
  storage?: NotificationStorageLike | null,
): Record<string, number> {
  if (!ids.length) return readSeenNotificationIds(userId, now, storage);
  const key = `${SEEN_KEY_PREFIX}${opaqueNotificationKey(userId)}`;
  const current = readSeenNotificationIds(userId, now, storage);
  const merged: Record<string, number> = { ...current };
  for (const id of ids) {
    if (id) merged[id] = now;
  }
  const pruned = pruneSeenMap(merged, now);
  memorySeen.set(key, pruned);
  const target = getStorage(storage);
  if (target) {
    try {
      target.setItem(key, JSON.stringify(pruned));
    } catch {
      /* Keep in-memory dedupe active for this tab. */
    }
  }
  return pruned;
}

/** Collect opaque dedupe keys for existing update items so enabling never replays history. */
export function collectWorkspaceUpdateIds(data: WorkspaceData): string[] {
  const ids: string[] = [];
  for (const entry of data.checkIns) {
    ids.push(`check-in:${opaqueNotificationKey(entry.id)}`);
  }
  for (const assignment of data.assignments) {
    ids.push(
      `plan:${opaqueNotificationKey(`${assignment.userId}:${assignment.planId}:${assignment.assignedAt}`)}`,
    );
  }
  for (const session of data.classes) {
    if (session.status !== 'live') continue;
    const waiting = session.participants
      .filter((person) => person.helpRequested)
      .map((person) => person.id)
      .sort();
    if (waiting.length) {
      ids.push(
        `help:${opaqueNotificationKey(`${session.id}:${session.startedAt ?? session.startsAt}:${waiting.join(',')}`)}`,
      );
    }
  }
  return ids;
}

/**
 * Pure selector producing privacy-safe browser notifications from existing WorkspaceData.
 * Display titles and bodies intentionally omit names, emails, check-in numbers, and notes.
 */
export function buildNotificationCandidates({
  data,
  prefs,
  seenIds,
  activeView,
  now = Date.now(),
}: {
  data: WorkspaceData;
  prefs: BrowserNotificationPrefs;
  seenIds: Record<string, number>;
  activeView: string;
  now?: number;
}): BrowserNotificationCandidate[] {
  if (!prefs.enabled || data.demo) return [];
  const base = '/app';
  const isCoach = data.permissions?.coach ?? data.user.role === 'coach';
  const isAdmin = data.permissions?.admin ?? false;
  const isStaff = isCoach || isAdmin;
  const isTrainee = data.permissions?.trainee ?? !isCoach;
  const inLiveRoom = activeView === 'studio';
  const optedInAt = prefs.optedInAt ?? 0;

  const sessionCandidates: BrowserNotificationCandidate[] = [];

  if (prefs.sessions && !inLiveRoom) {
    for (const session of data.classes) {
      const startMs = Date.parse(session.startsAt);
      const sessionTag = `geez-session-${opaqueNotificationKey(session.id)}`;
      if (session.status === 'live') {
        const id = `live:${opaqueNotificationKey(`${session.id}:${session.startedAt ?? session.startsAt}`)}`;
        if (seenIds[id]) continue;
        sessionCandidates.push({
          id,
          dedupeIds: [id],
          tag: sessionTag,
          title: 'Live session is on',
          body: 'A studio session is live now. Open Geez Squad to join.',
          url: `${base}?view=sessions`,
          kind: 'session-live',
        });
      } else if (
        session.status === 'scheduled' &&
        Number.isFinite(startMs) &&
        startMs > now &&
        startMs - now <= NOTIFICATION_SOON_WINDOW_MS
      ) {
        const id = `soon:${opaqueNotificationKey(`${session.id}:${session.startsAt}`)}`;
        if (seenIds[id]) continue;
        const minutes = Math.max(1, Math.ceil((startMs - now) / 60000));
        sessionCandidates.push({
          id,
          dedupeIds: [id],
          tag: sessionTag,
          title: 'Session starting soon',
          body:
            minutes === 1
              ? 'Starts in about 1 min. Open Geez Squad when you are ready.'
              : `Starts in about ${minutes} min. Open Geez Squad when you are ready.`,
          url: `${base}?view=sessions`,
          kind: 'session-soon',
        });
      }
    }
  }

  const candidates: BrowserNotificationCandidate[] = sessionCandidates.slice(0, 3);

  if (prefs.updates) {
    if (isStaff) {
      if (!inLiveRoom) {
        for (const session of data.classes) {
          if (session.status !== 'live') continue;
          const waiting = session.participants
            .filter((person) => person.helpRequested)
            .map((person) => person.id)
            .sort();
          if (!waiting.length) continue;
          const id = `help:${opaqueNotificationKey(`${session.id}:${session.startedAt ?? session.startsAt}:${waiting.join(',')}`)}`;
          if (seenIds[id]) continue;
          candidates.push({
            id,
            dedupeIds: [id],
            tag: `geez-help-${opaqueNotificationKey(session.id)}`,
            title: 'Help requested in live session',
            body:
              waiting.length === 1
                ? 'A trainee asked for help. Open the live room to check in.'
                : `${waiting.length} trainees asked for help. Open the live room to check in.`,
            url: `${base}?view=sessions`,
            kind: 'help-requested',
          });
          break;
        }
      }

      const freshCheckInIds = data.checkIns
        .filter((entry) => {
          if (entry.userId === data.user.id) return false;
          const createdMs = Date.parse(entry.createdAt);
          if (!Number.isFinite(createdMs) || createdMs > now) return false;
          if (now - createdMs > NOTIFICATION_RECENT_CHECK_IN_MS) return false;
          if (optedInAt && createdMs < optedInAt) return false;
          return !seenIds[`check-in:${opaqueNotificationKey(entry.id)}`];
        })
        .map((entry) => `check-in:${opaqueNotificationKey(entry.id)}`);

      if (freshCheckInIds.length > 0) {
        candidates.push({
          id: freshCheckInIds[0],
          dedupeIds: freshCheckInIds,
          tag: 'geez-workspace-check-ins',
          title: freshCheckInIds.length === 1 ? 'New trainee check-in' : 'New trainee check-ins',
          body:
            freshCheckInIds.length === 1
              ? 'A trainee submitted a check-in. Open Geez Squad to review.'
              : `${freshCheckInIds.length} new check-ins are ready to review.`,
          url: `${base}?view=check-ins`,
          kind: 'check-in',
        });
      }
    }

    if (isTrainee) {
      const freshPlanIds = data.assignments
        .filter((assignment) => {
          if (assignment.userId !== data.user.id) return false;
          const assignedMs = Date.parse(assignment.assignedAt);
          if (!Number.isFinite(assignedMs) || assignedMs > now) return false;
          if (optedInAt && assignedMs < optedInAt) return false;
          const id = `plan:${opaqueNotificationKey(`${assignment.userId}:${assignment.planId}:${assignment.assignedAt}`)}`;
          return !seenIds[id];
        })
        .map(
          (assignment) =>
            `plan:${opaqueNotificationKey(`${assignment.userId}:${assignment.planId}:${assignment.assignedAt}`)}`,
        );

      if (freshPlanIds.length > 0) {
        candidates.push({
          id: freshPlanIds[0],
          dedupeIds: freshPlanIds,
          tag: 'geez-workspace-plans',
          title: 'Workout plan updated',
          body: 'A workout plan is ready in your workspace.',
          url: `${base}?view=plans`,
          kind: 'plan-assigned',
        });
      }
    }
  }

  return candidates;
}

/** Must be invoked directly from a user gesture click handler. */
export async function requestBrowserNotificationPermission(
  runtime?: NotificationRuntime,
): Promise<BrowserNotificationPermission> {
  const { window: win } = resolveRuntime(runtime);
  const env = detectNotificationEnvironment(runtime);
  if (!env.supported) return 'unsupported';
  if (env.permission === 'granted' || env.permission === 'denied') return env.permission;
  const request = win?.Notification?.requestPermission;
  if (typeof request !== 'function') return 'unsupported';
  try {
    const result = await new Promise<NotificationPermission>((resolve, reject) => {
      let settled = false;
      const done = (value: NotificationPermission) => {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      };
      try {
        const maybePromise = request.call(win!.Notification, done);
        if (
          maybePromise &&
          typeof (maybePromise as Promise<NotificationPermission>).then === 'function'
        ) {
          (maybePromise as Promise<NotificationPermission>).then(done, reject);
        }
      } catch (err) {
        reject(err);
      }
    });
    return result === 'granted' || result === 'denied' ? result : 'default';
  } catch {
    return win?.Notification?.permission ?? 'default';
  }
}

async function resolveServiceWorkerRegistration(
  serviceWorker: NonNullable<NonNullable<NotificationRuntime['navigator']>['serviceWorker']>,
  timeoutMs: number,
): Promise<ServiceWorkerRegistration | null> {
  try {
    if (typeof serviceWorker.getRegistration === 'function') {
      const existing =
        (await serviceWorker.getRegistration('/')) ?? (await serviceWorker.getRegistration());
      if (existing?.active && typeof existing.showNotification === 'function') {
        return existing;
      }
    }
    if (!serviceWorker.ready) return null;
    const ready = await Promise.race<ServiceWorkerRegistration | null>([
      serviceWorker.ready,
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null), timeoutMs);
      }),
    ]);
    if (ready?.active && typeof ready.showNotification === 'function') return ready;
    return null;
  } catch {
    return null;
  }
}

/**
 * Delivers a notification via the active Service Worker when available (required on
 * mobile browsers such as Android Chrome and iOS Home Screen PWAs), falling back to
 * the desktop Notification constructor only when allowed.
 */
export async function deliverBrowserNotification(
  candidate: BrowserNotificationCandidate,
  runtime?: NotificationRuntime,
): Promise<NotificationDeliveryResult> {
  const { window: win, navigator: nav, onNavigate, swTimeoutMs = 2000 } = resolveRuntime(runtime);
  const env = detectNotificationEnvironment(runtime);
  if (!env.supported) return { shown: false, reason: 'unsupported-env' };
  if (env.permission !== 'granted') return { shown: false, reason: 'not-granted' };

  const safeUrl = safeNotificationUrl(candidate.url, '/app');
  const options: NotificationOptions = {
    body: candidate.body,
    tag: candidate.tag,
    icon: NOTIFICATION_ICON_URL,
    badge: NOTIFICATION_ICON_URL,
    data: { url: safeUrl },
  };

  if (nav?.serviceWorker) {
    const registration = await resolveServiceWorkerRegistration(nav.serviceWorker, swTimeoutMs);
    if (registration) {
      try {
        await registration.showNotification(candidate.title, options);
        return { shown: true, via: 'service-worker' };
      } catch {
        /* Fall through to desktop Notification constructor if permitted. */
      }
    }
  }

  const NotificationCtor = win?.Notification;
  if (!NotificationCtor) return { shown: false, reason: 'unavailable' };
  try {
    const instance = new NotificationCtor(candidate.title, {
      body: candidate.body,
      tag: candidate.tag,
      icon: NOTIFICATION_ICON_URL,
    });
    instance.onclick = () => {
      try {
        win?.focus?.();
      } catch {}
      try {
        instance.close?.();
      } catch {}
      onNavigate?.(safeUrl);
    };
    return { shown: true, via: 'window' };
  } catch (err) {
    if (err instanceof TypeError) {
      return { shown: false, reason: 'service-worker-required' };
    }
    return { shown: false, reason: 'show-failed' };
  }
}
