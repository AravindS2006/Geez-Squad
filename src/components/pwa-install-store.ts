'use client';
/**
 * Shared "install the app" state. Browsers fire `beforeinstallprompt` once, often before the
 * login page's install card mounts, so the event is captured here as soon as this module loads
 * (the root layout's AppInstall imports it) and any component can read it.
 */
import { useSyncExternalStore } from 'react';
import { installPlatform, type InstallPlatform } from '@/lib/install-platform';

export type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

export type { InstallPlatform };

type InstallState = {
  prompt: InstallEvent | null;
  installed: boolean;
  platform: InstallPlatform;
};

const listeners = new Set<() => void>();
let state: InstallState = { prompt: null, installed: false, platform: 'desktop' };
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
  set({ installed: standalone(), platform: detectPlatform() });
  display.addEventListener('change', () => set({ installed: standalone() }));
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    set({ prompt: event as InstallEvent });
  });
  window.addEventListener('appinstalled', () => set({ installed: true, prompt: null }));
}

if (typeof window !== 'undefined') start();

function subscribe(listener: () => void) {
  start();
  listeners.add(listener);
  return () => listeners.delete(listener);
}
const serverState: InstallState = { prompt: null, installed: false, platform: 'desktop' };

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
