/**
 * Visitor counts for the public pages (the home page and the coach directory), for the
 * studio's admins. Privacy first: no cookies, no IP addresses and no device storage. A
 * visitor is a one-way hash that changes every day (made on the server), so each studio day
 * counts a person once however many pages they open, and nobody can be followed across days.
 * Browsers that send Do Not Track or Global Privacy Control are not counted at all.
 *
 * This module is pure (the beacon schema, the filters and the counts), so it can be unit
 * tested.
 */
import { z } from 'zod';

export const SITE_PATHS = ['/', '/coaches', '/scan'] as const;
export type SitePath = (typeof SITE_PATHS)[number];

/** Bytes per beacon. A view beacon is about 60 bytes; older tabs may still send more. */
export const SITE_EVENT_MAX_BYTES = 6_000;
/** Requests per minute: per address and per server instance, plus one shared cap. */
export const SITE_EVENT_LIMITS = { perAddress: 40, perInstance: 3000, shared: 6000 };
export const SITE_RETENTION_DAYS = 400;

/**
 * One page view. Tabs opened before this release may still send their older, larger batches
 * (referrer, sections, pings); unknown fields are dropped and only a `view` event counts.
 */
export const siteBeaconSchema = z.object({
  path: z.enum(SITE_PATHS),
  events: z
    .array(z.object({ kind: z.string().max(20) }))
    .min(1)
    .max(40),
});
export type SiteBeacon = z.infer<typeof siteBeaconSchema>;

/** True when the beacon reports a page view (the only event that is stored). */
export const isPageView = (beacon: SiteBeacon) =>
  beacon.events.some((event) => event.kind === 'view');

const BOT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|monitor|inspectiontool/i;
/** Crawlers, link previews and headless browsers are not visitors. */
export function isBot(userAgent: string) {
  return !userAgent || BOT.test(userAgent);
}

/** Do Not Track or Global Privacy Control: the visit is not recorded. */
export function optedOut(headers: { get(name: string): string | null }) {
  return headers.get('dnt') === '1' || headers.get('sec-gpc') === '1';
}

/** Studio-time (IST) calendar fields for an event. */
export function studioClock(now: Date) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return {
    day: ist.toISOString().slice(0, 10),
    hour: ist.getUTCHours(),
    weekday: ist.getUTCDay(),
  };
}

/** The studio day `offset` days before `now` (0 is today). */
export function studioDayBefore(now: Date, offset: number) {
  return studioClock(new Date(now.getTime() - offset * 86_400_000)).day;
}

/** The oldest studio day the counts read: today and the 29 days before it. */
export const COUNT_WINDOW_DAYS = 30;

export type VisitorCounts = {
  /** Today's studio day (IST). */
  today: string;
  visitorsToday: number;
  /** Today and the 6 days before it. */
  visitors7: number;
  /** Today and the 29 days before it. */
  visitors30: number;
};

/**
 * Visitors per window from one row per (studio day, daily visitor key). A person counts once
 * per day: opening five pages, or the home page and the coach directory, is one visitor. The
 * key changes every day, so someone who comes back on another day counts on that day too.
 */
export function visitorCounts(rows: { day: string; visitor: string }[], now: Date): VisitorCounts {
  const today = studioDayBefore(now, 0);
  const from7 = studioDayBefore(now, 6);
  const from30 = studioDayBefore(now, COUNT_WINDOW_DAYS - 1);
  const seen = new Set<string>();
  let visitorsToday = 0;
  let visitors7 = 0;
  let visitors30 = 0;
  for (const row of rows) {
    if (row.day > today || row.day < from30) continue;
    const key = `${row.day}\n${row.visitor}`;
    if (seen.has(key)) continue;
    seen.add(key);
    visitors30 += 1;
    if (row.day >= from7) visitors7 += 1;
    if (row.day === today) visitorsToday += 1;
  }
  return { today, visitorsToday, visitors7, visitors30 };
}

/** Fixed numbers for the read-only demo workspace. */
export function sampleVisitorCounts(now: Date): VisitorCounts {
  return { today: studioDayBefore(now, 0), visitorsToday: 38, visitors7: 241, visitors30: 1046 };
}
