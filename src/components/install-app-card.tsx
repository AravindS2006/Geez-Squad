'use client';
/**
 * "Get the app" card. The full card sits on the login page; the compact one floats inside the
 * signed-in app. One tap installs where the browser makes a real app (Chrome and Samsung
 * Internet on Android, Chromium browsers on desktop). On Android, an app's built-in browser
 * (WhatsApp, Instagram), which cannot install at all, and browsers that only add a shortcut
 * with their own badge (Brave, Edge, Firefox, Opera, phone makers' browsers) get one tap to
 * reopen the page in Chrome, where Install makes a real app. iPhone Safari gets the two steps
 * to add it to the home screen. Hidden once the app runs installed.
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
import { chromeIntentUrl, installInChrome, installSteps } from '@/lib/install-platform';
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
  const { prompt, installed, installedElsewhere, platform, browser } = useInstallState();
  const [accepted, setAccepted] = useState(false);
  const [steps, setSteps] = useState(false);
  // Chrome and Samsung Internet announce that the app can be installed only after the
  // visitor has used the page for a moment. A tap before that waits for the announcement and
  // then opens the install popup, instead of showing menu steps.
  const [waiting, setWaiting] = useState(false);
  const toChrome = installInChrome(platform, browser);
  const usesPrompt = (platform === 'android' && !toChrome) || platform === 'desktop';
  useEffect(() => {
    if (!waiting) return;
    if (prompt) {
      void promptInstall().then((ok) => {
        setWaiting(false);
        setAccepted(ok);
      });
      return;
    }
    // Browsers that never announce it (Samsung Internet 27+, or any browser right after the
    // popup was dismissed) get their own menu steps.
    const timer = window.setTimeout(() => {
      setWaiting(false);
      setSteps(true);
    }, 6000);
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
      ) : installedElsewhere && !prompt ? (
        <p className={s.done} role="status">
          <Check size={16} aria-hidden="true" /> Geez Squad is already on this phone. Open it from
          your home screen.
        </p>
      ) : prompt && !toChrome ? (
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
      ) : toChrome ? (
        <>
          <a className={s.install} href={chromeIntentUrl(window.location.href)}>
            <ExternalLink size={18} aria-hidden="true" /> Open in Chrome to install
          </a>
          <p className={s.note}>
            {platform === 'android-inapp'
              ? 'This app’s browser can’t install apps. Chrome installs in one tap.'
              : 'This browser only adds a shortcut with its own badge. Chrome installs Geez Squad as a real app.'}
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
      {!prompt && !toChrome && steps && (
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
                <span>{installSteps(browser).menu}.</span>
              </li>
              <li>
                <PlusSquare size={16} aria-hidden="true" />
                <span>{installSteps(browser).item}.</span>
              </li>
              <li className={s.hint}>
                <span>
                  Already installed Geez Squad before? Open it from your home screen; the browser
                  does not offer to install it twice.
                </span>
              </li>
            </>
          )}
        </ol>
      )}
    </aside>
  );
}
