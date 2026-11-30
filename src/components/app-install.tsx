'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { X } from 'lucide-react';
import { promptInstall, useInstallState } from './pwa-install-store';

/**
 * Registers the service worker, shows the offline banner and, inside the signed-in app only, a
 * small install suggestion. The public landing page never shows it; the login page has its own
 * install card (`InstallAppCard`).
 */
export function AppInstall() {
  const { prompt, installed, platform } = useInstallState();
  const pathname = usePathname();
  const [offline, setOffline] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  useEffect(() => {
    try {
      setDismissed(sessionStorage.getItem('geez-install-dismissed:v1') === 'yes');
    } catch {}
    if (
      'serviceWorker' in navigator &&
      window.isSecureContext &&
      process.env.NODE_ENV === 'production'
    )
      void navigator.serviceWorker
        .register('/sw.js', { scope: '/', updateViaCache: 'none' })
        .catch(() => {});
    const connection = () => setOffline(!navigator.onLine);
    connection();
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    return () => {
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
    };
  }, []);
  const inApp = pathname?.startsWith('/app') ?? false;
  return (
    <>
      {offline && (
        <div className="connection-banner" role="status">
          Offline · Live coaching and new saves will resume when connected.
        </div>
      )}
      {inApp && !installed && !dismissed && (prompt || platform === 'ios-safari') && (
        <div className="app-install">
          <details>
            <summary>Install Geez Squad</summary>
            <p>Open your studio from your home screen.</p>
            {prompt ? (
              <button className="button dark" onClick={() => void promptInstall()}>
                Install app
              </button>
            ) : (
              <p>In Safari, open Share, then choose Add to Home Screen.</p>
            )}
          </details>
          <button
            className="install-dismiss"
            aria-label="Dismiss install suggestion"
            onClick={() => {
              setDismissed(true);
              try {
                sessionStorage.setItem('geez-install-dismissed:v1', 'yes');
              } catch {}
            }}
          >
            <X size={18} />
          </button>
        </div>
      )}
    </>
  );
}
