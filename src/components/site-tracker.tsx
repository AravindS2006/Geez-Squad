'use client';
/**
 * Anonymous traffic for one public page: a view, the sections a visitor reaches, engaged time,
 * a ping every minute while the page is visible (for "on the site now"), and enquiry taps
 * (WhatsApp, call and email links anywhere on the page). Events are batched and sent with
 * sendBeacon. Nothing is stored on the device, and Do Not Track, Global Privacy Control and
 * the admin preview (?preview=1) record nothing.
 */
import { useEffect } from 'react';
import { registerSiteTracker, type TrackedEvent } from '@/lib/site-track';
import { SITE_EVENT_MAX_BATCH, type Device, type SitePath } from '@/lib/site-analytics';

const ENDPOINT = '/api/site-events';

function device(): Device {
  const short = Math.min(window.screen.width, window.screen.height);
  if (short < 600) return 'phone';
  if (short < 1024 && navigator.maxTouchPoints > 0) return 'tablet';
  return 'desktop';
}

function zone() {
  try {
    const name = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return /^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){0,2}$/.test(name) ? name : undefined;
  } catch {
    return undefined;
  }
}

/** A lead from a link: WhatsApp, a phone call or an email. */
export function leadFromHref(href: string) {
  if (/^https:\/\/(wa\.me|api\.whatsapp\.com)\//.test(href)) return 'whatsapp';
  if (href.startsWith('tel:')) return 'call';
  if (href.startsWith('mailto:')) return 'email';
  return null;
}

export function SiteTracker({ path }: { path: SitePath }) {
  useEffect(() => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    const url = new URL(window.location.href);
    if (nav.doNotTrack === '1' || nav.globalPrivacyControl || url.searchParams.has('preview'))
      return;
    const utm = (key: string) => url.searchParams.get(`utm_${key}`)?.slice(0, 60) || undefined;
    const base = {
      path,
      referrer: document.referrer.slice(0, 400),
      utm: { source: utm('source'), medium: utm('medium'), campaign: utm('campaign') },
      zone: zone(),
      device: device(),
    };
    const queue: TrackedEvent[] = [{ kind: 'view', name: '', value: 0 }];
    const send = (events: TrackedEvent[], beacon: boolean) => {
      const body = JSON.stringify({ ...base, events });
      if (beacon && navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: 'text/plain' })))
        return;
      void fetch(ENDPOINT, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
      }).catch(() => {});
    };
    const flush = (beacon = false) => {
      while (queue.length) send(queue.splice(0, SITE_EVENT_MAX_BATCH), beacon);
    };
    const unregister = registerSiteTracker((event) => queue.push(event));

    // A section counts once, when it crosses the middle of the screen (works for sections
    // taller than the screen too).
    const seen = new Set<string>();
    const sections = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).id;
          if (!entry.isIntersecting || seen.has(id)) continue;
          seen.add(id);
          queue.push({ kind: 'section', name: id, value: 0 });
        }
      },
      { rootMargin: '-45% 0px -45% 0px' },
    );
    document.querySelectorAll('main section[id]').forEach((node) => sections.observe(node));

    // Enquiry taps anywhere on the page, sent at once (the tap often leaves the page).
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[href]');
      const lead = link ? leadFromHref(link.getAttribute('href') || '') : null;
      if (!lead) return;
      queue.push({ kind: 'lead', name: lead, value: 0 });
      flush(true);
    };
    document.addEventListener('click', onClick, true);

    // Engaged time: each stretch of visible time is sent when the page is hidden.
    let visibleSince = document.visibilityState === 'visible' ? Date.now() : 0;
    const closeStretch = () => {
      if (!visibleSince) return;
      const seconds = Math.round((Date.now() - visibleSince) / 1000);
      visibleSince = 0;
      if (seconds > 0) queue.push({ kind: 'engage', name: '', value: seconds });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        closeStretch();
        flush(true);
      } else visibleSince = Date.now();
    };
    const onHide = () => {
      closeStretch();
      flush(true);
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    const ping = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      queue.push({ kind: 'ping', name: '', value: 0 });
      flush();
    }, 60_000);
    const tick = window.setInterval(() => flush(), 10_000);
    flush();
    return () => {
      window.clearInterval(ping);
      window.clearInterval(tick);
      sections.disconnect();
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
      closeStretch();
      flush(true);
      unregister();
    };
  }, [path]);
  return null;
}
