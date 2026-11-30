'use client';
/**
 * Shared "install the app" state. Browsers fire `beforeinstallprompt` once, often before the
 * login page's install card mounts, so the event is captured here as soon as this module loads
 * (the root layout's AppInstall imports it) and any component can read it.
 */
import { useSyncExternalStore } from 'react';
import {
  androidBrowser,
  installPlatform,
  type AndroidBrowser,
  type InstallPlatform,
} from '@/lib/install-platform';

export type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

export type { AndroidBrowser, InstallPlatform };

type InstallState = {
  prompt: InstallEvent | null;
  /** Running as the installed app (home-screen window). */
  installed: boolean;
  /** The app is already installed on this device, but this page is open in the browser. */
  installedElsewhere: boolean;
  platform: InstallPlatform;
  browser: AndroidBrowser;
};

const listeners = new Set<() => void>();
const initial: InstallState = {
  prompt: null,
  installed: false,
  installedElsewhere: false,
  platform: 'desktop',
  browser: 'other',
};
let state: InstallState = initial;
let started = false;

function set(next: Partial<InstallState>) {
  state = { ...state, ...next };
  for (const listener of listeners) listener();
}

function detectPlatform(): InstallPlatform {
  return installPlatform(navigator.userAgent, navigator.platform, navigator.maxTouchPoints);
}

function start() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const display = window.matchMedia('(display-mode: standalone)');
  const standalone = () =>
    display.matches || !!(navigator as Navigator & { standalone?: boolean }).standalone;
  set({
    installed: standalone(),
    platform: detectPlatform(),
    browser: androidBrowser(navigator.userAgent, 'brave' in navigator),
  });
  // Chromium browsers never offer to install an app that is already on the device. The
  // manifest lists the app itself under related_applications, so this can tell.
  const related = (navigator as Navigator & { getInstalledRelatedApps?: () => Promise<unknown[]> })
    .getInstalledRelatedApps;
  if (related)
    void related
      .call(navigator)
      .then((apps) => {
        if (apps.length) set({ installedElsewhere: true });
      })
      .catch(() => {});
  display.addEventListener('change', () => set({ installed: standalone() }));
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set({ prompt: event as InstallEvent });
  });
  window.addEventListener('appinstalled', () => set({ installedElsewhere: true, prompt: null }));
}

if (typeof window !== 'undefined') start();

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const serverState: InstallState = initial;

export function useInstallState() {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => serverState,
  );
}

/** Shows the browser's install dialog; resolves true when the visitor accepted. */
export async function promptInstall(): Promise<boolean> {
  const event = state.prompt;
  if (!event) return false;
  try {
    await event.prompt();
  } catch (error) {
    // Called too long after the tap (no user activation): keep the event so the next tap
    // opens the dialog. An event that was already used cannot be shown again.
    if ((error as Error)?.name === 'InvalidStateError') set({ prompt: null });
    return false;
  }
  set({ prompt: null });
  const choice = await event.userChoice;
  return choice.outcome === 'accepted';
}
