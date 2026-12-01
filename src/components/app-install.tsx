'use client';
import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { installInChrome } from '@/lib/install-platform';
import { InstallAppCard } from './install-app-card';
import { useInstallState } from './pwa-install-store';
import s from './install-app-card.module.css';

/**
 * Registers the service worker, shows the offline banner, offers a new version as soon as it is
 * ready ("Update ready · Refresh", instead of waiting for every window to close), and, inside
 * the workspace only (/app, the /demo sample studio and /studio pages), a compact install card. The public landing page never shows install;
 * the login page has the full card.
 */
export function AppInstall() {
  const { prompt, installed, installedElsewhere, platform } = useInstallState();
  const pathname = usePathname();
  const [offline, setOffline] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const reloading = useRef(false);
  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem('geez-install-dismissed:v1') === 'yes');
    } catch {}
    const connection = () => setOffline(!navigator.onLine);
    connection();
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    let registration: ServiceWorkerRegistration | null = null;
    const checkForUpdate = () => {
      if (document.visibilityState === 'visible') void registration?.update().catch(() => {});
    };
    const onControllerChange = () => {
      if (reloading.current) window.location.reload();
    };
    if (
      'serviceWorker' in navigator &&
      window.isSecureContext &&
      process.env.NODE_ENV === 'production'
    ) {
      void navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .then((reg) => {
          registration = reg;
          // Only an update (a page already controlled) is offered; a first install just works.
          if (reg.waiting && navigator.serviceWorker.controller) setWaiting(reg.waiting);
          reg.addEventListener('updatefound', () => {
            const next = reg.installing;
            next?.addEventListener('statechange', () => {
              if (next.state === 'installed' && navigator.serviceWorker.controller)
                setWaiting(next);
            });
          });
        })
        .catch(() => {});
      navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
      document.addEventListener('visibilitychange', checkForUpdate);
    }
    return () => {
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      navigator.serviceWorker?.removeEventListener('controllerchange', onControllerChange);
      document.removeEventListener('visibilitychange', checkForUpdate);
    };
  }, []);
  // The workspace: the signed-in app, the sample studio and a studio's own pages.
  const inApp = /^\/(app|demo|studio)(\/|$)/.test(pathname ?? '');
  const offerInstall =
    inApp &&
    !installed &&
    !installedElsewhere &&
    !dismissed &&
    // Every phone browser can install (or be sent to one that can); a computer only when its
    // browser has offered the install popup.
    (!!prompt ||
      platform === 'ios-safari' ||
      platform === 'ios-other' ||
      platform === 'android' ||
      installInChrome(platform));
  return (
    <>
      {offline && (
        <div className="connection-banner" role="status">
          Offline · Live coaching and new saves will resume when connected.
        </div>
      )}
      {waiting && !offline && pathname !== '/' && (
        <div className={`connection-banner ${s.updateBanner}`} role="status">
          <RefreshCw size={16} aria-hidden="true" /> A new version of Geez Squad is ready.
          <button
            type="button"
            onClick={() => {
              reloading.current = true;
              waiting.postMessage('SKIP_WAITING');
            }}
          >
            Refresh
          </button>
        </div>
      )}
      {offerInstall && (
        <div className="app-install">
          <InstallAppCard
            compact
            onDismiss={() => {
              setDismissed(true);
              try {
                sessionStorage.setItem('geez-install-dismissed:v1', 'yes');
              } catch {}
            }}
          />
        </div>
      )}
    </>
  );
}
