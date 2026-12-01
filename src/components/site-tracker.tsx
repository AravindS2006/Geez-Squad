'use client';
/**
 * Counts one anonymous page view for a public page: a single small beacon when the page
 * opens, and nothing after that. Nothing is stored on the device, and Do Not Track, Global
 * Privacy Control and the admin preview (?preview=1) send nothing.
 */
import { useEffect } from 'react';
import type { SitePath } from '@/lib/site-analytics';

const ENDPOINT = '/api/site-events';

export function SiteTracker({ path }: { path: SitePath }) {
  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (
      nav.doNotTrack === '1' ||
      nav.globalPrivacyControl ||
      new URL(window.location.href).searchParams.has('preview')
    )
      return;
    const body = JSON.stringify({ path, events: [{ kind: 'view' }] });
    if (navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'text/plain' }))) return;
    void fetch(ENDPOINT, {
      method: 'POST',
      body,
      headers: { 'Content-Type': 'application/json' },
      keepalive: true,
    }).catch(() => {});
  }, [path]);
  return null;
}
