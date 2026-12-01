/**
 * The page-side entry point for site traffic events. Components call `trackSite` (the
 * assistant, the story player); it does nothing unless a SiteTracker is mounted on the page,
 * so the app, the login page and any visitor who opted out record nothing.
 */
import type { SiteEventKind } from './site-analytics';

export type TrackedEvent = { kind: SiteEventKind; name: string; value: number };
let sink: ((event: TrackedEvent) => void) | null = null;

/** Used by SiteTracker; returns the function that unregisters it. */
export function registerSiteTracker(next: (event: TrackedEvent) => void) {
  sink = next;
  return () => {
    if (sink === next) sink = null;
  };
}

export function trackSite(kind: SiteEventKind, name = '', value = 0) {
  sink?.({
    kind,
    name: name
      .toLowerCase()
      .replace(/[^a-z0-9:_-]/g, '-')
      .slice(0, 60),
    value: Math.max(0, Math.min(86_400, Math.round(value) || 0)),
  });
}
