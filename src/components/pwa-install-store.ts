'use client';
/**
 * Shared "install the app" state. Browsers fire `beforeinstallprompt` once, often before the
 * login page's install card mounts, so the event is captured here as soon as this module loads
 * (the root layout's AppInstall imports it) and any component can read it.
 */
import { useSyncExternalStore } from 'react';

export type InstallEvent = Event & {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: string }>;
};

export type InstallPlatform = 'ios-safari' | 'ios-other' | 'android' | 'desktop';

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
  const agent = navigator.userAgent;
  const ios =
    /iPhone|iPad|iPod/.test(agent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (ios) return /CriOS|FxiOS|EdgiOS|OPiOS/.test(agent) ? 'ios-other' : 'ios-safari';
  return /Android/.test(agent) ? 'android' : 'desktop';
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
    const choice = await event.userChoice;
    return choice.outcome === 'accepted';
  } finally {
    set({ prompt: null });
  }
}
