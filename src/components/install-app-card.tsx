'use client';
/**
 * "Get the app" card on the login page. One tap installs where the browser supports it
 * (Chrome, Edge, Samsung Internet on Android and desktop); iPhone Safari and other browsers get
 * the two steps to add it to the home screen. Hidden once the app runs installed.
 */
import { useState } from 'react';
import { Check, Download, MoreVertical, PlusSquare, Share, Smartphone } from 'lucide-react';
import { GeezMark } from './geez-mark';
import { promptInstall, useInstallState } from './pwa-install-store';
import s from './install-app-card.module.css';

export function InstallAppCard() {
  const { prompt, installed, platform } = useInstallState();
  const [accepted, setAccepted] = useState(false);
  const [steps, setSteps] = useState(false);
  if (installed) return null;
  return (
    <aside className={s.card} aria-labelledby="install-title">
      <span className={s.icon} aria-hidden="true">
        <GeezMark size={48} animated />
      </span>
      <div className={s.copy}>
        <h2 id="install-title">Get the Geez Squad app</h2>
        <p>
          Free. Opens from your home screen, full screen and fast, with check-in, workouts and your
          coach one tap away.
        </p>
      </div>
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
