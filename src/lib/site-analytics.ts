/**
 * Site traffic for the public pages (the home page and the coach directory), built for the
 * studio's admins. Privacy first: no cookies, no IP addresses and no device storage. A visitor
 * is a one-way hash that changes every day (made on the server), so counts are "daily unique
 * visitors" and nobody can be followed across days. Browsers that send Do Not Track or Global
 * Privacy Control are not counted at all.
 *
 * This module is pure: the event schema, the normalisers, and the report the dashboard shows
 * (KPIs, trend, live visitors, lead funnel, sources, audience, sections, videos, peak hours and
 * written insights), so all of it can be unit tested.
 */
import { z } from 'zod';
import { landingVideos } from './landing-videos';

export const SITE_PATHS = ['/', '/coaches'] as const;
export type SitePath = (typeof SITE_PATHS)[number];
export const SITE_EVENT_KINDS = [
  'view',
  'section',
  'ping',
  'engage',
  'assistant',
  'lead',
  'video',
] as const;
export type SiteEventKind = (typeof SITE_EVENT_KINDS)[number];
export const DEVICES = ['phone', 'tablet', 'desktop'] as const;
export type Device = (typeof DEVICES)[number];

/** Bytes per beacon and events per batch; the tracker stays well under both. */
export const SITE_EVENT_MAX_BYTES = 6_000;
export const SITE_EVENT_MAX_BATCH = 40;
/** Requests per minute: per address and per server instance, plus one shared cap. */
export const SITE_EVENT_LIMITS = { perAddress: 40, perInstance: 3000, shared: 6000 };
export const SITE_RETENTION_DAYS = 400;
/** A visitor counts as "live" for this long after their last event (pings come every 60 s). */
export const LIVE_WINDOW_MS = 5 * 60_000;
export const RANGES = [7, 30, 90] as const;
export type RangeDays = (typeof RANGES)[number];

const token = z
  .string()
  .max(60)
  .regex(/^[a-z0-9:_-]*$/i)
  .default('');
const label = z
  .string()
  .max(60)
  .transform((value) =>
    value
      .replace(/[^\p{L}\p{N} ._-]/gu, '')
      .trim()
      .slice(0, 60),
  );
export const siteBatchSchema = z
  .object({
    path: z.enum(SITE_PATHS),
    referrer: z.string().max(400).default(''),
    utm: z
      .object({ source: label.optional(), medium: label.optional(), campaign: label.optional() })
      .strict()
      .default({}),
    zone: z
      .string()
      .max(64)
      .regex(/^[A-Za-z]+(?:\/[A-Za-z0-9_+-]+){0,2}$/)
      .optional(),
    device: z.enum(DEVICES).optional(),
    events: z
      .array(
        z
          .object({
            kind: z.enum(SITE_EVENT_KINDS),
            name: token,
            value: z.number().int().min(0).max(86_400).default(0),
          })
          .strict(),
      )
      .min(1)
      .max(SITE_EVENT_MAX_BATCH),
  })
  .strict();
export type SiteBatch = z.infer<typeof siteBatchSchema>;

const BOT =
  /bot|crawl|spider|slurp|preview|facebookexternalhit|whatsapp|headless|lighthouse|monitor/i;
/** Crawlers, link previews and headless browsers are not visitors. */
export function isBot(userAgent: string) {
  return !userAgent || BOT.test(userAgent);
}

/** Do Not Track or Global Privacy Control: the visit is not recorded. */
export function optedOut(headers: { get(name: string): string | null }) {
  return headers.get('dnt') === '1' || headers.get('sec-gpc') === '1';
}

const KNOWN_SOURCES: [RegExp, string][] = [
  [/(^|\.)instagram\.com$/, 'Instagram'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, 'Facebook'],
  [/(^|\.)(whatsapp\.com|wa\.me)$/, 'WhatsApp'],
  [/(^|\.)google\.[a-z.]+$/, 'Google'],
  [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'],
  [/(^|\.)(t\.co|twitter\.com|x\.com)$/, 'X'],
  [/(^|\.)linkedin\.com$/, 'LinkedIn'],
  [/(^|\.)bing\.com$/, 'Bing'],
  [/(^|\.)duckduckgo\.com$/, 'DuckDuckGo'],
];

/**
 * Where a visit came from, from the page's referrer: a known network by name, another site by
 * its host, or '' for direct visits and links within the site itself.
 */
export function referrerLabel(referrer: string, ownHost: string) {
  let host: string;
  try {
    host = new URL(referrer).hostname.toLowerCase();
  } catch {
    return '';
  }
  const own = ownHost.toLowerCase().split(':')[0];
  if (!host || host === own) return '';
  for (const [pattern, name] of KNOWN_SOURCES) if (pattern.test(host)) return name;
  return host.replace(/^(www|m|l|lm)\./, '').slice(0, 60);
}

/** The visit's source: a campaign's utm_source wins over the referrer; otherwise "Direct". */
export function sourceLabel(row: { source: string; referrer: string }) {
  const utm = row.source.trim();
  if (utm) {
    const known = KNOWN_SOURCES.find(([, name]) => name.toLowerCase() === utm.toLowerCase());
    return known ? known[1] : utm;
  }
  return row.referrer || 'Direct';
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

/** The first studio day of a range ending today (inclusive), and the range before it. */
export function rangeDays(now: Date, days: number) {
  const day = (offset: number) => studioClock(new Date(now.getTime() - offset * 86_400_000)).day;
  return {
    from: day(days - 1),
    to: day(0),
    previousFrom: day(2 * days - 1),
    previousTo: day(days),
  };
}

/** Page sections in page order, for the "how far people get" chart. */
export const SECTIONS: { id: string; label: string }[] = [
  { id: 'stars', label: 'Celebrity sessions' },
  { id: 'about', label: 'Who we are' },
  { id: 'method', label: 'The Geez method' },
  { id: 'programs', label: 'Programs' },
  { id: 'play', label: 'Find yours' },
  { id: 'coaches', label: 'Coaches' },
  { id: 'studio', label: 'In the studio' },
  { id: 'stories', label: 'Member stories' },
  { id: 'online', label: 'Train online' },
  { id: 'plans', label: 'Plans' },
  { id: 'challenges', label: 'Challenges' },
  { id: 'squad-life', label: 'Inside the squad' },
  { id: 'community', label: 'Community' },
  { id: 'visit', label: 'Visit the studio' },
];
export const LEAD_CHANNELS: { id: string; label: string }[] = [
  { id: 'whatsapp', label: 'WhatsApp' },
  { id: 'call', label: 'Call' },
  { id: 'email', label: 'Email' },
  { id: 'copy', label: 'Copied message' },
];

export type FunnelStep = 'visited' | 'explored' | 'assistant' | 'request' | 'contacted';
/** Funnel steps with how a sentence refers to people at each step. */
const FUNNEL: { id: FunnelStep; label: string; who: string; next: string }[] = [
  { id: 'visited', label: 'Visited', who: 'visited', next: 'visit' },
  {
    id: 'explored',
    label: 'Explored 3+ sections',
    who: 'explored the page',
    next: 'explore the page',
  },
  {
    id: 'assistant',
    label: 'Opened the assistant',
    who: 'opened the assistant',
    next: 'open the assistant',
  },
  { id: 'request', label: 'Chose a request', who: 'chose a request', next: 'choose a request' },
  {
    id: 'contacted',
    label: 'Contacted the studio',
    who: 'contacted the studio',
    next: 'contact the studio',
  },
];

/** What the database queries return for one range (see site-analytics-server.ts). */
export type SiteRaw = {
  days: number;
  from: string;
  to: string;
  /** One row per visitor and day with their page views (kind "view"). */
  visitorDays: { day: string; visitor: string; views: number }[];
  previous: { visitors: number; views: number; leads: number };
  live: number;
  /** Distinct (kind, name, visitor) for assistant, lead and section events. */
  steps: { kind: string; name: string; visitor: string }[];
  /** Distinct visitor audience fields from their views. */
  audience: {
    visitor: string;
    referrer: string;
    source: string;
    campaign: string;
    device: string;
    country: string;
    zone: string;
  }[];
  heat: { weekday: number; hour: number; count: number }[];
  videos: { name: string; plays: number; completed: number; avgPercent: number }[];
  engagedSeconds: { average: number; samples: number };
  pages: { path: string; views: number }[];
};

export type Ranked = { key: string; label: string; visitors: number; leads?: number };
export type Insight = { tone: 'up' | 'down' | 'info'; text: string };
export type SiteReport = {
  days: number;
  from: string;
  to: string;
  kpis: {
    visitors: number;
    views: number;
    leads: number;
    conversion: number;
    engagedSeconds: number;
    live: number;
    change: { visitors: number | null; views: number | null; leads: number | null };
  };
  daily: { day: string; visitors: number; views: number; leads: number }[];
  funnel: { id: FunnelStep; label: string; visitors: number; share: number }[];
  channels: Ranked[];
  sources: Ranked[];
  campaigns: Ranked[];
  devices: Ranked[];
  countries: Ranked[];
  zones: Ranked[];
  sections: { id: string; label: string; visitors: number; share: number }[];
  videos: { id: string; title: string; plays: number; completion: number; average: number }[];
  pages: { path: string; views: number }[];
  heat: number[][];
  peak: { weekday: number; hour: number } | null;
  insights: Insight[];
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** "7 PM" for 19. */
export function hourLabel(hour: number) {
  const h = hour % 12 || 12;
  return `${h} ${hour < 12 ? 'AM' : 'PM'}`;
}
export function weekdayLabel(weekday: number) {
  return WEEKDAYS[weekday] ?? '';
}

/** Percentage change, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number) {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}
const share = (part: number, whole: number) => (whole ? part / whole : 0);

function rank(
  entries: Map<string, { visitors: Set<string>; label: string }>,
  leadVisitors: Set<string>,
  limit: number,
): Ranked[] {
  return [...entries.entries()]
    .map(([key, entry]) => ({
      key,
      label: entry.label,
      visitors: entry.visitors.size,
      leads: [...entry.visitors].filter((visitor) => leadVisitors.has(visitor)).length,
    }))
    .sort((a, b) => b.visitors - a.visitors || a.label.localeCompare(b.label))
    .slice(0, limit);
}

/** Every studio day from `from` to `to`, inclusive. */
export function daysBetween(from: string, to: string) {
  const out: string[] = [];
  for (
    let t = Date.parse(`${from}T00:00:00Z`);
    t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400;
    t += 86_400_000
  )
    out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

export function buildSiteReport(raw: SiteRaw): SiteReport {
  const visitors = new Set(raw.visitorDays.map((row) => row.visitor));
  const views = raw.visitorDays.reduce((sum, row) => sum + row.views, 0);
  const byKind = (kind: string, test: (name: string) => boolean = () => true) =>
    new Set(raw.steps.filter((s) => s.kind === kind && test(s.name)).map((s) => s.visitor));
  const leadVisitors = byKind('lead');
  const leadCount = leadVisitors.size;

  // Daily trend.
  const visitorDay = new Map(raw.visitorDays.map((row) => [row.visitor, row.day]));
  const daily = daysBetween(raw.from, raw.to).map((day) => {
    const rows = raw.visitorDays.filter((row) => row.day === day);
    return {
      day,
      visitors: rows.length,
      views: rows.reduce((sum, row) => sum + row.views, 0),
      leads: [...leadVisitors].filter((visitor) => visitorDay.get(visitor) === day).length,
    };
  });

  // Funnel: visited → explored (3+ sections) → opened the assistant → chose a request →
  // contacted the studio.
  const sectionCount = new Map<string, number>();
  for (const step of raw.steps)
    if (step.kind === 'section')
      sectionCount.set(step.visitor, (sectionCount.get(step.visitor) ?? 0) + 1);
  const explored = [...sectionCount.values()].filter((count) => count >= 3).length;
  const opened = byKind('assistant', (name) => name === 'open').size;
  const requested = byKind('assistant', (name) => name.startsWith('intent:')).size;
  const counts: Record<FunnelStep, number> = {
    visited: visitors.size,
    explored,
    assistant: opened,
    request: requested,
    contacted: leadCount,
  };
  const funnel = FUNNEL.map((step) => ({
    id: step.id,
    label: step.label,
    visitors: counts[step.id],
    share: share(counts[step.id], visitors.size),
  }));

  const channels: Ranked[] = LEAD_CHANNELS.map((channel) => ({
    key: channel.id,
    label: channel.label,
    visitors: byKind('lead', (name) => name === channel.id).size,
  })).filter((channel) => channel.visitors > 0);

  // Audience: one visitor can appear once per distinct value.
  const group = (pick: (row: SiteRaw['audience'][number]) => string, fallback: string) => {
    const map = new Map<string, { visitors: Set<string>; label: string }>();
    for (const row of raw.audience) {
      const value = pick(row) || fallback;
      const entry = map.get(value) ?? { visitors: new Set<string>(), label: value };
      entry.visitors.add(row.visitor);
      map.set(value, entry);
    }
    return map;
  };
  const sources = rank(group(sourceLabel, 'Direct'), leadVisitors, 8);
  const campaigns = rank(
    group((row) => row.campaign, ''),
    leadVisitors,
    6,
  ).filter((row) => row.key !== '');
  const devices = rank(
    group((row) => row.device, 'Unknown'),
    leadVisitors,
    4,
  );
  const countries = rank(
    group((row) => row.country, 'Unknown'),
    leadVisitors,
    8,
  );
  const zones = rank(
    group((row) => row.zone, 'Unknown'),
    leadVisitors,
    8,
  );

  const sections = SECTIONS.map((section) => {
    const reached = byKind('section', (name) => name === section.id).size;
    return { ...section, visitors: reached, share: share(reached, visitors.size) };
  });

  const videos = raw.videos
    .map((row) => ({
      id: row.name,
      title: videoTitle(row.name),
      plays: row.plays,
      completion: share(row.completed, row.plays),
      average: Math.round(row.avgPercent),
    }))
    .sort((a, b) => b.plays - a.plays);

  const heat = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const cell of raw.heat)
    if (heat[cell.weekday] && cell.hour >= 0 && cell.hour < 24)
      heat[cell.weekday]![cell.hour] += cell.count;
  let peak: SiteReport['peak'] = null;
  let peakCount = 0;
  heat.forEach((row, weekday) =>
    row.forEach((count, hour) => {
      if (count > peakCount) {
        peakCount = count;
        peak = { weekday, hour };
      }
    }),
  );

  const report: SiteReport = {
    days: raw.days,
    from: raw.from,
    to: raw.to,
    kpis: {
      visitors: visitors.size,
      views,
      leads: leadCount,
      conversion: share(leadCount, visitors.size),
      engagedSeconds: Math.round(raw.engagedSeconds.average),
      live: raw.live,
      change: {
        visitors: percentChange(visitors.size, raw.previous.visitors),
        views: percentChange(views, raw.previous.views),
        leads: percentChange(leadCount, raw.previous.leads),
      },
    },
    daily,
    funnel,
    channels,
    sources,
    campaigns,
    devices,
    countries,
    zones,
    sections,
    videos,
    pages: [...raw.pages].sort((a, b) => b.views - a.views),
    heat,
    peak,
    insights: [],
  };
  report.insights = siteInsights(report);
  return report;
}

export function videoTitle(id: string) {
  const video = landingVideos.find((item) => item.id === id);
  if (!video) return id;
  return video.kind === 'award' ? `${video.title}: ${video.caption}` : video.title;
}

const pct = (value: number) => `${Math.round(value * 100)}%`;

/**
 * Short, plain-language findings for the top of the dashboard, most useful first. Each rule
 * needs enough data to mean something, so a quiet week says little rather than something wrong.
 */
export function siteInsights(report: SiteReport): Insight[] {
  const out: Insight[] = [];
  const { kpis } = report;
  const period = `the previous ${report.days} days`;
  if (kpis.visitors === 0) {
    out.push({
      tone: 'info',
      text: 'No visits recorded yet in this period. Share the site link on Instagram or WhatsApp to get the first ones.',
    });
    return out;
  }
  const change = kpis.change.visitors;
  if (change !== null && change >= 20) {
    const top = report.sources[0];
    out.push({
      tone: 'up',
      text: `Visitors are up ${change}% on ${period}${top ? `, with ${top.label} the biggest source` : ''}.`,
    });
  } else if (change !== null && change <= -20) {
    out.push({
      tone: 'down',
      text: `Visitors are down ${Math.abs(change)}% on ${period}. A fresh post or challenge usually brings people back.`,
    });
  }
  const converting = report.sources
    .filter((source) => source.visitors >= 5 && (source.leads ?? 0) > 0)
    .map((source) => ({ ...source, rate: share(source.leads ?? 0, source.visitors) }))
    .sort((a, b) => b.rate - a.rate)[0];
  if (converting)
    out.push({
      tone: 'up',
      text: `${converting.label} visitors enquire the most: ${pct(converting.rate)} of them contacted the studio.`,
    });
  if (report.peak && kpis.visitors >= 10)
    out.push({
      tone: 'info',
      text: `Most visits land on ${weekdayLabel(report.peak.weekday)} around ${hourLabel(report.peak.hour)} IST, a good time to post.`,
    });
  const video = report.videos[0];
  if (video && video.plays >= 3)
    out.push({
      tone: 'info',
      text: `${video.title} is the most watched video (${video.plays} plays, ${pct(video.completion)} watched to the end).`,
    });
  // The biggest drop between consecutive funnel steps after "explored", where the step before
  // has enough people to mean something.
  let worst: { who: string; next: string; lost: number } | null = null;
  for (let i = 2; i < report.funnel.length; i++) {
    const before = report.funnel[i - 1]!;
    const after = report.funnel[i]!;
    if (before.visitors < 5) continue;
    const lost = 1 - share(after.visitors, before.visitors);
    const words = FUNNEL.find((step) => step.id === after.id)!;
    const who = FUNNEL.find((step) => step.id === before.id)!.who;
    if (!worst || lost > worst.lost) worst = { who, next: words.next, lost };
  }
  if (worst && worst.lost >= 0.5)
    out.push({
      tone: 'down',
      text: `${pct(worst.lost)} of people who ${worst.who} did not go on to ${worst.next}.`,
    });
  const abroad = report.countries
    .filter((country) => country.key !== 'IN' && country.key !== 'Unknown')
    .reduce((sum, country) => sum + country.visitors, 0);
  if (abroad > 0 && kpis.visitors >= 10)
    out.push({
      tone: 'info',
      text: `${pct(share(abroad, kpis.visitors))} of visitors are outside India, a good audience for online coaching.`,
    });
  const plans = report.sections.find((section) => section.id === 'plans');
  if (plans && kpis.visitors >= 10 && plans.share < 0.3)
    out.push({
      tone: 'info',
      text: `Only ${pct(plans.share)} of visitors scroll down to the plans. Link to them from your posts to bring them closer.`,
    });
  return out.slice(0, 5);
}

/**
 * A believable sample for the read-only demo workspace: same shape as a real report, built
 * from a fixed seed so it does not jump between visits.
 */
export function sampleSiteRaw(now: Date, days: number): SiteRaw {
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const { from, to } = rangeDays(now, days);
  const visitorDays: SiteRaw['visitorDays'] = [];
  const steps: SiteRaw['steps'] = [];
  const audience: SiteRaw['audience'] = [];
  // [referrer, utm source, campaign, share of visits]
  const sources = [
    ['Instagram', '', '', 0.42],
    ['', '', '', 0.22],
    ['Google', '', '', 0.18],
    ['WhatsApp', '', '', 0.1],
    ['', 'instagram', 'december-challenge', 0.08],
  ] as const;
  const zones = ['Asia/Kolkata', 'Asia/Kolkata', 'Asia/Kolkata', 'Asia/Dubai', 'Europe/London'];
  const countries = ['IN', 'IN', 'IN', 'AE', 'GB'];
  const dayList = daysBetween(from, to);
  dayList.forEach((day, index) => {
    const weekend = [0, 6].includes(new Date(`${day}T12:00:00Z`).getUTCDay());
    const count = Math.round((weekend ? 38 : 26) + index * 0.6 + random() * 12);
    for (let i = 0; i < count; i++) {
      const visitor = `${day}-${i}`;
      visitorDays.push({ day, visitor, views: 1 + Math.floor(random() * 2.2) });
      let pick = random();
      const source = sources.find(([, , , weight]) => (pick -= weight) < 0) ?? sources[0];
      const zoneIndex = Math.floor(random() * zones.length);
      audience.push({
        visitor,
        referrer: source[0],
        source: source[1],
        campaign: source[2],
        device: random() < 0.78 ? 'phone' : random() < 0.5 ? 'desktop' : 'tablet',
        country: countries[zoneIndex]!,
        zone: zones[zoneIndex]!,
      });
      let reach = 0;
      for (const section of SECTIONS) {
        if (random() > 0.93 - reach * 0.05) break;
        steps.push({ kind: 'section', name: section.id, visitor });
        reach += 1;
      }
      if (random() < 0.2) {
        steps.push({ kind: 'assistant', name: 'open', visitor });
        if (random() < 0.6) {
          steps.push({ kind: 'assistant', name: 'intent:demo', visitor });
          if (random() < 0.55)
            steps.push({ kind: 'lead', name: random() < 0.8 ? 'whatsapp' : 'call', visitor });
        }
      }
    }
  });
  const heat: SiteRaw['heat'] = [];
  for (let weekday = 0; weekday < 7; weekday++)
    for (let hour = 0; hour < 24; hour++) {
      const evening = hour >= 18 && hour <= 21 ? 3 : hour >= 6 && hour <= 9 ? 2 : 0.6;
      const weekend = weekday === 0 || weekday === 6 ? 1.4 : 1;
      heat.push({
        weekday,
        hour,
        count: Math.round(evening * weekend * (2 + random() * 4) * (days / 7)),
      });
    }
  const videos = landingVideos
    .filter((video) => video.kind !== 'award')
    .slice(0, 10)
    .map((video, index) => {
      const plays = Math.round((60 - index * 5 + random() * 10) * (days / 7));
      return {
        name: video.id,
        plays,
        completed: Math.round(plays * (0.35 + random() * 0.3)),
        avgPercent: 48 + random() * 30,
      };
    });
  const leads = new Set(steps.filter((s) => s.kind === 'lead').map((s) => s.visitor)).size;
  return {
    days,
    from,
    to,
    visitorDays,
    previous: {
      visitors: Math.round(new Set(visitorDays.map((r) => r.visitor)).size * 0.82),
      views: Math.round(visitorDays.reduce((sum, row) => sum + row.views, 0) * 0.8),
      leads: Math.round(leads * 0.7),
    },
    live: 4,
    steps,
    audience,
    heat,
    videos,
    engagedSeconds: { average: 96, samples: 400 },
    pages: [
      { path: '/', views: Math.round(visitorDays.length * 1.2) },
      { path: '/coaches', views: Math.round(visitorDays.length * 0.18) },
    ],
  };
}
