'use client';
/**
 * "Get the app" card. The full card sits on the login page; the compact one floats inside the
 * signed-in app. One tap installs where the browser supports it (Chrome, Edge, Samsung
 * Internet on Android and desktop); an app's built-in browser on Android (WhatsApp, Instagram),
 * which cannot install at all, gets one tap to reopen the page in Chrome, where Install works;
 * iPhone Safari and other browsers get the two steps to add it to the home screen. Hidden once
 * the app runs installed.
 */
import { useEffect, useState } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { chromeIntentUrl } from '@/lib/install-platform';
import { GeezMark } from './geez-mark';
import { promptInstall, useInstallState } from './pwa-install-store';
import s from './install-app-card.module.css';

export function InstallAppCard({
  compact = false,
  onDismiss,
}: {
  compact?: boolean;
  onDismiss?: () => void;
}) {
  const { prompt, installed, platform } = useInstallState();
  const [accepted, setAccepted] = useState(false);
  const [steps, setSteps] = useState(false);
  // Chromium browsers (Chrome, Brave, Edge, Samsung Internet) announce that the app can be
  // installed only after the visitor has used the page for a moment. A tap before that waits
  // for the announcement and then opens the install popup, instead of showing menu steps.
  const [waiting, setWaiting] = useState(false);
  const usesPrompt = platform === 'android' || platform === 'desktop';
  useEffect(() => {
    if (!waiting) return;
    if (prompt) {
      void promptInstall().then((ok) => {
        setWaiting(false);
        setAccepted(ok);
      });
      return;
    }
    // Browsers that never announce it (Firefox, some others) get the menu steps.
    const timer = window.setTimeout(() => {
      setWaiting(false);
      setSteps(true);
    }, 10000);
    return () => window.clearTimeout(timer);
  }, [waiting, prompt]);
  const titleId = compact ? 'install-title-compact' : 'install-title';
  if (installed) return null;
  return (
    <aside className={compact ? `${s.card} ${s.compact}` : s.card} aria-labelledby={titleId}>
      <span className={s.icon} aria-hidden="true">
        <GeezMark size={compact ? 40 : 48} animated />
      </span>
      <div className={s.copy}>
        <h2 id={titleId}>{compact ? 'Install Geez Squad' : 'Get the Geez Squad app'}</h2>
        <p>
          {compact
            ? 'One tap from your home screen, full screen and fast.'
            : 'Free. Opens from your home screen, full screen and fast, with check-in, workouts and your coach one tap away.'}
        </p>
      </div>
      {onDismiss && (
        <button
          type="button"
          className={s.dismiss}
          aria-label="Dismiss install suggestion"
          onClick={onDismiss}
        >
          <X size={18} aria-hidden="true" />
        </button>
      )}
      {accepted ? (
        <p className={s.done} role="status">
          <Check size={16} aria-hidden="true" /> Installing. Find Geez Squad on your home screen.
        </p>
      ) : prompt ? (
        <button
          type="button"
          className={s.install}
          onClick={() => void promptInstall().then((ok) => setAccepted(ok))}
        >
          <Download size={18} aria-hidden="true" /> Install app
        </button>
      ) : waiting ? (
        <p className={s.waiting} role="status">
          <Download size={16} aria-hidden="true" /> Opening the installer…
        </p>
      ) : usesPrompt && !steps ? (
        <button type="button" className={s.install} onClick={() => setWaiting(true)}>
          <Download size={18} aria-hidden="true" /> Install app
        </button>
      ) : platform === 'android-inapp' ? (
        <>
          <a className={s.install} href={chromeIntentUrl(window.location.href)}>
            <ExternalLink size={18} aria-hidden="true" /> Open in Chrome to install
          </a>
          <p className={s.note}>
            This app’s browser can’t install apps. Chrome installs in one tap.
          </p>
        </>
      ) : (
        <button
          type="button"
          className={s.install}
          aria-expanded={steps}
          aria-controls="install-steps"
          onClick={() => setSteps((value) => !value)}
        >
          <Smartphone size={18} aria-hidden="true" /> {steps ? 'Hide steps' : 'Add to home screen'}
        </button>
      )}
      {!prompt && steps && (
        <ol id="install-steps" className={s.steps}>
          {platform === 'ios-safari' ? (
            <>
              <li>
                <Share size={16} aria-hidden="true" />
                <span>
                  Tap <b>Share</b> in Safari’s toolbar.
                </span>
              </li>
              <li>
                <PlusSquare size={16} aria-hidden="true" />
                <span>
                  Choose <b>Add to Home Screen</b>, then
                  <b> Add</b>.
                </span>
              </li>
            </>
          ) : platform === 'ios-other' ? (
            <>
              <li>
                <Share size={16} aria-hidden="true" />
                <span>
                  Open this page in <b>Safari</b> (iPhone apps install from Safari).
                </span>
              </li>
              <li>
                <PlusSquare size={16} aria-hidden="true" />
                <span>
                  Tap <b>Share</b>, then <b>Add to Home Screen</b>.
                </span>
              </li>
            </>
          ) : (
            <>
              <li>
                <MoreVertical size={16} aria-hidden="true" />
                <span>
                  Open your browser’s menu (<b>⋮</b> or <b>…</b>).
                </span>
              </li>
              <li>
                <PlusSquare size={16} aria-hidden="true" />
                <span>
                  Choose <b>Install app</b> or <b>Add to Home screen</b>.
                </span>
              </li>
            </>
          )}
        </ol>
      )}
    </aside>
  );
}
