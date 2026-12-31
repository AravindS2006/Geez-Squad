'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import type { WorkspaceData } from '@/lib/types';
import {
  buildNotificationCandidates,
  collectWorkspaceUpdateIds,
  defaultNotificationPrefs,
  deliverBrowserNotification,
  detectNotificationEnvironment,
  getBrowserNotificationStatus,
  markNotificationIdsSeen,
  readNotificationPrefs,
  readSeenNotificationIds,
  requestBrowserNotificationPermission,
  writeNotificationPrefs,
  type BrowserNotificationEnvironment,
  type BrowserNotificationPrefs,
  type BrowserNotificationStatus,
} from '@/lib/browser-notifications';
import s from './workspace-notifications.module.css';

export type WorkspaceNotificationController = {
  status: BrowserNotificationStatus;
  env: BrowserNotificationEnvironment;
  prefs: BrowserNotificationPrefs;
  busy: boolean;
  message: string;
  error: string;
  enable: () => Promise<void>;
  disable: () => void;
  setCategory: (category: 'sessions' | 'updates', value: boolean) => void;
};

const INITIAL_ENV: BrowserNotificationEnvironment = {
  supported: false,
  permission: 'unsupported',
  hasServiceWorker: false,
  secureContext: true,
  iosRequiresInstall: false,
  unsupportedReason: null,
};

export function useWorkspaceNotifications({
  data,
  activeView,
  onNavigate,
}: {
  data: WorkspaceData;
  activeView: string;
  onNavigate: (url: string) => void;
}): WorkspaceNotificationController {
  const [env, setEnv] = useState<BrowserNotificationEnvironment>(INITIAL_ENV);
  const [prefs, setPrefs] = useState<BrowserNotificationPrefs>(defaultNotificationPrefs);
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [tick, setTick] = useState(0);

  const dataRef = useRef(data);
  const navigateRef = useRef(onNavigate);
  const dispatchingRef = useRef(false);

  useEffect(() => {
    dataRef.current = data;
    navigateRef.current = onNavigate;
  }, [data, onNavigate]);

  // Read browser capabilities and per-user preferences after hydration.
  useEffect(() => {
    const sync = () => {
      setEnv(detectNotificationEnvironment());
      setPrefs(readNotificationPrefs(data.user.id));
      setHydrated(true);
    };
    const frame = requestAnimationFrame(sync);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') setEnv(detectNotificationEnvironment());
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [data.user.id]);

  const status = getBrowserNotificationStatus(env, prefs);

  // Re-evaluate once a minute when enabled so scheduled sessions entering the 15-minute
  // window fire even between workspace polls.
  useEffect(() => {
    if (!hydrated || data.demo || status !== 'enabled') return;
    const interval = setInterval(() => setTick((value) => value + 1), 60000);
    return () => clearInterval(interval);
  }, [hydrated, data.demo, status]);

  // Deliver newly eligible notifications from already-authorized WorkspaceData.
  useEffect(() => {
    if (!hydrated || data.demo || status !== 'enabled' || dispatchingRef.current) return;
    const now = Date.now();
    const seen = readSeenNotificationIds(data.user.id, now);
    const candidates = buildNotificationCandidates({
      data,
      prefs,
      seenIds: seen,
      activeView,
      now,
    });
    if (!candidates.length) return;

    let cancelled = false;
    dispatchingRef.current = true;
    void (async () => {
      try {
        for (const candidate of candidates) {
          if (cancelled) break;
          // Re-check storage right before delivery to reduce duplicate alerts across tabs.
          const latestSeen = readSeenNotificationIds(data.user.id, Date.now());
          const unseenIds = candidate.dedupeIds.filter((id) => !latestSeen[id]);
          if (!unseenIds.length) continue;

          // Mark as seen before calling the OS so parallel tabs/polls do not double-fire.
          markNotificationIdsSeen(data.user.id, unseenIds, Date.now());
          const result = await deliverBrowserNotification(candidate, {
            onNavigate: (url) => navigateRef.current(url),
          });
          if (!result.shown && result.reason === 'service-worker-required' && !cancelled) {
            setError(
              'This browser requires an installed app service worker to display notifications.',
            );
          }
        }
      } finally {
        dispatchingRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [hydrated, data, prefs, activeView, status, tick]);

  async function enable() {
    setMessage('');
    setError('');
    const currentEnv = detectNotificationEnvironment();
    setEnv(currentEnv);
    if (!currentEnv.supported) {
      setError(currentEnv.unsupportedReason ?? 'This browser does not support web notifications.');
      return;
    }
    if (currentEnv.permission === 'denied') {
      setError(
        'Notifications are blocked in your browser settings. Allow them for this site to turn alerts back on.',
      );
      return;
    }
    setBusy(true);
    try {
      const permission = await requestBrowserNotificationPermission();
      const updatedEnv = detectNotificationEnvironment();
      setEnv({ ...updatedEnv, permission });
      if (permission === 'granted') {
        const now = Date.now();
        // Seed existing updates so turning alerts on never replays older check-ins or plans.
        markNotificationIdsSeen(data.user.id, collectWorkspaceUpdateIds(dataRef.current), now);
        const next: BrowserNotificationPrefs = {
          ...prefs,
          enabled: true,
          optedInAt: now,
        };
        setPrefs(next);
        writeNotificationPrefs(data.user.id, next);
        setMessage('Browser notifications are on for this device.');
      } else if (permission === 'denied') {
        const next: BrowserNotificationPrefs = { ...prefs, enabled: false };
        setPrefs(next);
        writeNotificationPrefs(data.user.id, next);
        setError(
          'Notifications are blocked in your browser settings. You can allow them there anytime.',
        );
      } else {
        setMessage('Notification permission was not granted.');
      }
    } finally {
      setBusy(false);
    }
  }

  function disable() {
    setMessage('');
    setError('');
    const next: BrowserNotificationPrefs = { ...prefs, enabled: false };
    setPrefs(next);
    writeNotificationPrefs(data.user.id, next);
    setMessage('Browser notifications are off for this device.');
  }

  function setCategory(category: 'sessions' | 'updates', value: boolean) {
    setMessage('');
    setError('');
    const next: BrowserNotificationPrefs = {
      ...prefs,
      [category]: value,
    };
    setPrefs(next);
    writeNotificationPrefs(data.user.id, next);
  }

  return {
    status,
    env,
    prefs,
    busy,
    message,
    error,
    enable,
    disable,
    setCategory,
  };
}

export function NotificationPreferences({
  controller,
  demo,
}: {
  controller: WorkspaceNotificationController;
  demo: boolean;
}) {
  const headingId = useId();
  const { status, env, prefs, busy, message, error, enable, disable, setCategory } = controller;

  const badgeLabel = demo
    ? 'Sample studio'
    : status === 'enabled'
      ? 'On'
      : status === 'blocked'
        ? 'Blocked'
        : status === 'unsupported'
          ? 'Unavailable'
          : 'Off';

  const badgeClass = demo
    ? `${s.badge} ${s.badgeMuted}`
    : status === 'enabled'
      ? `${s.badge} ${s.badgeOn}`
      : status === 'blocked'
        ? `${s.badge} ${s.badgeBlocked}`
        : s.badge;

  return (
    <section className={s.card} aria-labelledby={headingId}>
      <div className={s.heading}>
        {status === 'enabled' && !demo ? (
          <Bell size={17} aria-hidden="true" />
        ) : (
          <BellOff size={17} aria-hidden="true" />
        )}
        <strong id={headingId}>Browser notifications</strong>
        <span className={badgeClass}>{badgeLabel}</span>
      </div>

      {demo ? (
        <p className={s.copy}>
          Browser alerts are off in the sample studio. Sign in to opt in for live session and
          workspace notifications on your device.
        </p>
      ) : status === 'unsupported' ? (
        <p className={s.copy}>
          {env.unsupportedReason ?? 'This browser does not support web notifications.'}
        </p>
      ) : status === 'blocked' ? (
        <>
          <p className={s.copy}>
            Your browser has blocked notifications for Geez Squad. To turn them on, allow
            notifications for this site in your browser settings and refresh.
          </p>
          <p className={s.hint}>
            We never retry permission prompts automatically. Upcoming sessions remain listed below.
          </p>
        </>
      ) : status === 'enabled' ? (
        <>
          <p className={s.copy}>Alerts are enabled on this browser while Geez Squad is open.</p>
          <div className={s.toggles}>
            <label className={s.toggle}>
              <input
                type="checkbox"
                checked={prefs.sessions}
                onChange={(event) => setCategory('sessions', event.target.checked)}
              />
              <span className={s.toggleText}>
                <span>Upcoming &amp; live sessions</span>
                <small>Alert 15 minutes before start and when a session goes live.</small>
              </span>
            </label>
            <label className={s.toggle}>
              <input
                type="checkbox"
                checked={prefs.updates}
                onChange={(event) => setCategory('updates', event.target.checked)}
              />
              <span className={s.toggleText}>
                <span>Workspace updates</span>
                <small>
                  Generic alerts for live help requests, new check-ins, or assigned plans.
                </small>
              </span>
            </label>
          </div>
          <div className={s.actions}>
            <button type="button" className="button outline" onClick={disable} disabled={busy}>
              Turn off
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={s.copy}>
            Get optional browser alerts when a session starts soon, goes live, or has a relevant
            workspace update. Only turns on when you ask.
          </p>
          <div className={s.actions}>
            <button
              type="button"
              className="button dark"
              onClick={() => void enable()}
              disabled={busy}
            >
              {busy ? 'Requesting permission…' : 'Enable notifications'}
            </button>
          </div>
        </>
      )}

      {!demo && status !== 'unsupported' && (
        <p className={s.hint}>
          Lock-screen alerts omit emails, check-in scores, health notes, and private coaching
          messages.
        </p>
      )}
      {message && (
        <p className={s.status} role="status" aria-live="polite">
          {message}
        </p>
      )}
      {error && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
