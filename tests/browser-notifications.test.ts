import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import {
  NOTIFICATION_MAX_SEEN_IDS,
  buildNotificationCandidates,
  collectWorkspaceUpdateIds,
  defaultNotificationPrefs,
  deliverBrowserNotification,
  detectNotificationEnvironment,
  getBrowserNotificationStatus,
  markNotificationIdsSeen,
  opaqueNotificationKey,
  readNotificationPrefs,
  readSeenNotificationIds,
  requestBrowserNotificationPermission,
  safeNotificationUrl,
  writeNotificationPrefs,
  type NotificationRuntime,
  type NotificationStorageLike,
} from '../src/lib/browser-notifications';
import type { CheckInView, ClassView, WorkspaceData } from '../src/lib/types';

const NOW = Date.parse('2026-10-12T10:00:00.000Z');

function memoryStorage(throwOnAccess = false): NotificationStorageLike {
  const map = new Map<string, string>();
  return {
    getItem(key) {
      if (throwOnAccess) throw new Error('blocked');
      return map.get(key) ?? null;
    },
    setItem(key, value) {
      if (throwOnAccess) throw new Error('blocked');
      map.set(key, value);
    },
  };
}

function makeClass(overrides: Partial<ClassView> = {}): ClassView {
  return {
    id: 'class-1',
    title: '1:1 with Priya SecretName',
    startsAt: new Date(NOW + 10 * 60000).toISOString(),
    duration: 45,
    capacity: 2,
    status: 'scheduled',
    exercise: 'squat',
    revision: 0,
    paused: false,
    startedAt: null,
    endedAt: null,
    coachId: 'coach-1',
    coachName: 'Alex Morgan',
    planId: null,
    participants: [],
    ...overrides,
  };
}

function makeCheckIn(overrides: Partial<CheckInView> = {}): CheckInView {
  return {
    id: 'ci-1',
    userId: 'trainee-1',
    userName: 'Priya SecretName',
    energy: 1,
    soreness: 5,
    effort: 9,
    sleepHours: 3.5,
    bodyweightKg: 62.4,
    note: 'Private injury note for coach only',
    createdAt: new Date(NOW - 5 * 60000).toISOString(),
    ...overrides,
  };
}

function makeWorkspace(overrides: Partial<WorkspaceData> = {}): WorkspaceData {
  return {
    user: {
      id: 'coach-1',
      name: 'Alex Morgan',
      email: 'alex@example.com',
      role: 'coach',
      goal: '',
    },
    studio: { id: 'studio-1', name: 'Geez Studio' },
    permissions: { admin: false, coach: true, trainee: false, role: 'coach' },
    clients: [],
    plans: [],
    classes: [],
    billing: 'active',
    services: { video: true, billing: false, email: false },
    demo: false,
    workoutSets: [],
    checkIns: [],
    assignments: [],
    ...overrides,
  };
}

describe('browser-notifications environment and status', () => {
  it('detects unsupported HTTP, missing Notification API, and iOS browser tab guidance', () => {
    expect(
      detectNotificationEnvironment({
        window: { isSecureContext: false },
        navigator: {},
      }),
    ).toMatchObject({ supported: false, permission: 'unsupported', secureContext: false });

    const iosTab = detectNotificationEnvironment({
      window: {
        isSecureContext: true,
        matchMedia: () => ({ matches: false }),
      },
      navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)' },
    });
    expect(iosTab.supported).toBe(false);
    expect(iosTab.iosRequiresInstall).toBe(true);
    expect(iosTab.unsupportedReason).toMatch(/Home Screen/i);

    expect(
      getBrowserNotificationStatus(
        { supported: false, permission: 'unsupported' },
        { enabled: true },
      ),
    ).toBe('unsupported');
    expect(
      getBrowserNotificationStatus({ supported: true, permission: 'denied' }, { enabled: true }),
    ).toBe('blocked');
    expect(
      getBrowserNotificationStatus({ supported: true, permission: 'granted' }, { enabled: false }),
    ).toBe('off');
    expect(
      getBrowserNotificationStatus({ supported: true, permission: 'granted' }, { enabled: true }),
    ).toBe('enabled');
  });

  it('requests permission via promise or legacy callback API without throwing', async () => {
    const promiseReq = vi.fn().mockResolvedValue('granted' as NotificationPermission);
    const runtimePromise: NotificationRuntime = {
      window: {
        isSecureContext: true,
        Notification: Object.assign(function Fake() {}, {
          permission: 'default' as NotificationPermission,
          requestPermission: promiseReq,
        }) as unknown as NonNullable<NotificationRuntime['window']>['Notification'],
      },
    };
    expect(await requestBrowserNotificationPermission(runtimePromise)).toBe('granted');
    expect(promiseReq).toHaveBeenCalledTimes(1);

    const callbackReq = vi.fn((cb?: (p: NotificationPermission) => void) => {
      cb?.('denied');
    });
    const runtimeCallback: NotificationRuntime = {
      window: {
        isSecureContext: true,
        Notification: Object.assign(function Fake() {}, {
          permission: 'default' as NotificationPermission,
          requestPermission: callbackReq,
        }) as unknown as NonNullable<NotificationRuntime['window']>['Notification'],
      },
    };
    expect(await requestBrowserNotificationPermission(runtimeCallback)).toBe('denied');

    const alreadyDenied = vi.fn();
    expect(
      await requestBrowserNotificationPermission({
        window: {
          isSecureContext: true,
          Notification: Object.assign(function Fake() {}, {
            permission: 'denied' as NotificationPermission,
            requestPermission: alreadyDenied,
          }) as unknown as NonNullable<NotificationRuntime['window']>['Notification'],
        },
      }),
    ).toBe('denied');
    expect(alreadyDenied).not.toHaveBeenCalled();
  });
});

describe('browser-notifications privacy and URL validation', () => {
  it('allows only same-origin /app or /demo navigation targets', () => {
    expect(safeNotificationUrl('/app?view=sessions')).toBe('/app?view=sessions');
    expect(safeNotificationUrl('/demo?view=plans')).toBe('/demo?view=plans');
    expect(safeNotificationUrl('https://evil.example/app')).toBe('/app');
    expect(safeNotificationUrl('//evil.example/app')).toBe('/app');
    expect(safeNotificationUrl('/application?view=sessions')).toBe('/app');
    expect(safeNotificationUrl('javascript:alert(1)')).toBe('/app');
    expect(safeNotificationUrl('/app\\evil')).toBe('/app');
  });

  it('never leaks names, emails, health scores, or notes into notification text or dedupe keys', () => {
    const data = makeWorkspace({
      classes: [
        makeClass({ status: 'live', startedAt: new Date(NOW - 60000).toISOString() }),
        makeClass({
          id: 'class-2',
          title: 'Private rehab with Priya',
          startsAt: new Date(NOW + 8 * 60000).toISOString(),
        }),
      ],
      checkIns: [makeCheckIn()],
    });
    const candidates = buildNotificationCandidates({
      data,
      prefs: { enabled: true, sessions: true, updates: true, optedInAt: NOW - 10 * 60000 },
      seenIds: {},
      activeView: 'dashboard',
      now: NOW,
    });
    expect(candidates.length).toBeGreaterThanOrEqual(3);
    const serialized = JSON.stringify(candidates);
    for (const secret of [
      'Priya',
      'SecretName',
      'alex@example.com',
      'Private injury note',
      '62.4',
      '3.5',
      'soreness',
      'rehab',
    ]) {
      expect(serialized.toLowerCase()).not.toContain(secret.toLowerCase());
    }
  });
});

describe('browser-notifications candidate rules and dedupe', () => {
  it('emits upcoming/live sessions and role-appropriate updates, coalescing multiple check-ins', () => {
    const coachData = makeWorkspace({
      classes: [
        makeClass({
          id: 'live-1',
          status: 'live',
          startedAt: new Date(NOW - 60000).toISOString(),
          participants: [
            { id: 't1', name: 'Trainee One', helpRequested: true, metric: null, summary: null },
          ],
        }),
        makeClass({
          id: 'soon-1',
          status: 'scheduled',
          startsAt: new Date(NOW + 10 * 60000).toISOString(),
        }),
        makeClass({
          id: 'later-1',
          status: 'scheduled',
          startsAt: new Date(NOW + 60 * 60000).toISOString(),
        }),
      ],
      checkIns: [
        makeCheckIn({ id: 'ci-new-1', createdAt: new Date(NOW - 2 * 60000).toISOString() }),
        makeCheckIn({ id: 'ci-new-2', createdAt: new Date(NOW - 1 * 60000).toISOString() }),
        makeCheckIn({ id: 'ci-old', createdAt: new Date(NOW - 30 * 60000).toISOString() }),
        makeCheckIn({
          id: 'ci-self',
          userId: 'coach-1',
          createdAt: new Date(NOW - 60000).toISOString(),
        }),
      ],
    });
    const prefs = { enabled: true, sessions: true, updates: true, optedInAt: NOW - 10 * 60000 };
    const candidates = buildNotificationCandidates({
      data: coachData,
      prefs,
      seenIds: {},
      activeView: 'dashboard',
      now: NOW,
    });
    expect(candidates.map((c) => c.kind)).toEqual([
      'session-live',
      'session-soon',
      'help-requested',
      'check-in',
    ]);
    const checkInAlert = candidates.find((c) => c.kind === 'check-in')!;
    expect(checkInAlert.dedupeIds).toHaveLength(2);
    expect(checkInAlert.body).toContain('2 new check-ins');

    // Suppresses live room alerts while already inside studio.
    const inStudio = buildNotificationCandidates({
      data: coachData,
      prefs,
      seenIds: {},
      activeView: 'studio',
      now: NOW,
    });
    expect(inStudio.map((c) => c.kind)).toEqual(['check-in']);

    // Demo mode and disabled preferences never emit notifications.
    expect(
      buildNotificationCandidates({
        data: { ...coachData, demo: true },
        prefs,
        seenIds: {},
        activeView: 'dashboard',
        now: NOW,
      }),
    ).toEqual([]);
    expect(
      buildNotificationCandidates({
        data: coachData,
        prefs: defaultNotificationPrefs(),
        seenIds: {},
        activeView: 'dashboard',
        now: NOW,
      }),
    ).toEqual([]);
  });

  it('notifies trainees about newly assigned plans only after opt-in', () => {
    const traineeData = makeWorkspace({
      user: {
        id: 'trainee-1',
        name: 'Member',
        email: 'member@example.com',
        role: 'trainee',
        goal: '',
      },
      permissions: { admin: false, coach: false, trainee: true, role: 'trainee' },
      assignments: [
        {
          userId: 'trainee-1',
          planId: 'plan-old',
          assignedAt: new Date(NOW - 3600000).toISOString(),
        },
        {
          userId: 'trainee-1',
          planId: 'plan-new',
          assignedAt: new Date(NOW - 30000).toISOString(),
        },
        { userId: 'other', planId: 'plan-other', assignedAt: new Date(NOW - 10000).toISOString() },
      ],
    });
    const candidates = buildNotificationCandidates({
      data: traineeData,
      prefs: { enabled: true, sessions: true, updates: true, optedInAt: NOW - 60000 },
      seenIds: {},
      activeView: 'dashboard',
      now: NOW,
    });
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      kind: 'plan-assigned',
      title: 'Workout plan updated',
      url: '/app?view=plans',
    });

    const seed = Object.fromEntries(collectWorkspaceUpdateIds(traineeData).map((id) => [id, NOW]));
    expect(
      buildNotificationCandidates({
        data: traineeData,
        prefs: { enabled: true, sessions: true, updates: true, optedInAt: NOW - 60000 },
        seenIds: seed,
        activeView: 'dashboard',
        now: NOW,
      }),
    ).toEqual([]);
  });

  it('persists prefs/dedupe, bounds stored IDs, and falls back when storage throws', () => {
    const store = memoryStorage();
    const prefs = { enabled: true, sessions: true, updates: false, optedInAt: NOW };
    writeNotificationPrefs('user-a', prefs, store);
    expect(readNotificationPrefs('user-a', store)).toEqual(prefs);

    const manyIds = Array.from({ length: NOTIFICATION_MAX_SEEN_IDS + 25 }, (_, i) => `id-${i}`);
    markNotificationIdsSeen('user-a', manyIds, NOW, store);
    const seen = readSeenNotificationIds('user-a', NOW, store);
    expect(Object.keys(seen)).toHaveLength(NOTIFICATION_MAX_SEEN_IDS);

    const broken = memoryStorage(true);
    writeNotificationPrefs('user-b', prefs, broken);
    expect(readNotificationPrefs('user-b', broken)).toEqual(prefs);
    markNotificationIdsSeen('user-b', [opaqueNotificationKey('check-in-99')], NOW, broken);
    expect(
      readSeenNotificationIds('user-b', NOW, broken)[opaqueNotificationKey('check-in-99')],
    ).toBe(NOW);
  });
});

describe('browser-notifications delivery and service worker click handling', () => {
  const sampleCandidate = {
    id: 'live-1',
    dedupeIds: ['live-1'],
    tag: 'geez-session-1',
    title: 'Live session is on',
    body: 'A studio session is live now. Open Geez Squad to join.',
    url: '/app?view=sessions',
    kind: 'session-live' as const,
  };

  it('keeps browser APIs when the workspace supplies only a navigation callback', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('window', { isSecureContext: true, Notification: { permission: 'granted' } });
    vi.stubGlobal('navigator', {
      serviceWorker: { getRegistration: async () => ({ active: {}, showNotification }) },
    });
    try {
      const result = await deliverBrowserNotification(sampleCandidate, { onNavigate: vi.fn() });
      expect(result.shown).toBe(true);
      expect(showNotification).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it('prefers serviceWorker.showNotification for mobile compatibility', async () => {
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const windowCtor = vi.fn();
    const result = await deliverBrowserNotification(sampleCandidate, {
      window: {
        isSecureContext: true,
        Notification: Object.assign(windowCtor, {
          permission: 'granted' as NotificationPermission,
        }) as unknown as NonNullable<NotificationRuntime['window']>['Notification'],
      },
      navigator: {
        serviceWorker: {
          getRegistration: async () =>
            ({ active: {}, showNotification }) as unknown as ServiceWorkerRegistration,
        },
      },
    });
    expect(result).toEqual({ shown: true, via: 'service-worker' });
    expect(showNotification).toHaveBeenCalledWith(
      'Live session is on',
      expect.objectContaining({
        tag: 'geez-session-1',
        data: { url: '/app?view=sessions' },
      }),
    );
    expect(windowCtor).not.toHaveBeenCalled();
  });

  it('handles Android Chrome Illegal constructor TypeError without throwing', async () => {
    const throwingCtor = vi.fn(function () {
      throw new TypeError('Illegal constructor');
    });
    const result = await deliverBrowserNotification(sampleCandidate, {
      window: {
        isSecureContext: true,
        Notification: Object.assign(throwingCtor, {
          permission: 'granted' as NotificationPermission,
        }) as unknown as NonNullable<NotificationRuntime['window']>['Notification'],
      },
      navigator: {},
    });
    expect(result).toEqual({ shown: false, reason: 'service-worker-required' });
  });

  it('handles notificationclick safely in public/sw.js', async () => {
    const listeners = new Map<string, (event: unknown) => void>();
    const focus = vi.fn().mockResolvedValue(undefined);
    const navigate = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(undefined);
    const close = vi.fn();

    vm.runInNewContext(readFileSync('public/sw.js', 'utf8'), {
      URL,
      Response,
      caches: { open: vi.fn(), keys: vi.fn().mockResolvedValue([]), match: vi.fn() },
      self: {
        location: { origin: 'https://geez.example' },
        clients: {
          claim: vi.fn(),
          openWindow,
          matchAll: vi
            .fn()
            .mockResolvedValue([{ url: 'https://geez.example/app', focus, navigate }]),
        },
        addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
      },
    });

    const clickHandler = listeners.get('notificationclick');
    expect(clickHandler).toBeTypeOf('function');

    let pending: Promise<unknown> | undefined;
    clickHandler?.({
      notification: { close, data: { url: '/app?view=sessions' } },
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise;
      },
    });
    await pending;
    expect(close).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/app?view=sessions');
    expect(focus).toHaveBeenCalledTimes(1);
    expect(openWindow).not.toHaveBeenCalled();

    // Malicious external URL falls back to /app.
    navigate.mockClear();
    clickHandler?.({
      notification: { close, data: { url: 'https://evil.example/phish' } },
      waitUntil: (promise: Promise<unknown>) => {
        pending = promise;
      },
    });
    await pending;
    expect(navigate).not.toHaveBeenCalled();
    expect(focus).toHaveBeenCalledTimes(2);
  });
});
