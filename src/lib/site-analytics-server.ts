import 'server-only';
import { db } from './db';
import {
  LIVE_WINDOW_MS,
  rangeDays,
  referrerLabel,
  studioClock,
  type SiteBatch,
  type SiteRaw,
} from './site-analytics';

/** Stores one beacon's events for the visitor. Audience fields are kept on every row. */
export async function recordSiteBatch({
  studioId,
  visitor,
  batch,
  ownHost,
  country,
  now,
}: {
  studioId: string;
  visitor: string;
  batch: SiteBatch;
  ownHost: string;
  country: string;
  now: Date;
}) {
  const clock = studioClock(now);
  const shared = {
    studioId,
    ...clock,
    visitor,
    path: batch.path,
    referrer: referrerLabel(batch.referrer, ownHost),
    source: batch.utm.source ?? '',
    campaign: batch.utm.campaign ?? '',
    device: batch.device ?? '',
    country: /^[A-Z]{2}$/.test(country) ? country : '',
    zone: batch.zone ?? '',
  };
  await db.siteEvent.createMany({
    data: batch.events.map((event) => ({
      ...shared,
      kind: event.kind,
      name: event.name,
      value: event.value,
    })),
  });
}

/** The grouped counts one dashboard range needs, for one studio only. */
export async function loadSiteRaw(studioId: string, now: Date, days: number): Promise<SiteRaw> {
  const { from, to, previousFrom, previousTo } = rangeDays(now, days);
  const inRange = { studioId, day: { gte: from, lte: to } };
  const previous = { studioId, day: { gte: previousFrom, lte: previousTo } };
  const [
    visitorDays,
    previousViews,
    previousLeads,
    live,
    steps,
    audience,
    heat,
    plays,
    completed,
    engaged,
    pages,
  ] = await Promise.all([
    db.siteEvent.groupBy({
      by: ['day', 'visitor'],
      where: { ...inRange, kind: 'view' },
      _count: { _all: true },
    }),
    db.siteEvent.groupBy({
      by: ['visitor'],
      where: { ...previous, kind: 'view' },
      _count: { _all: true },
    }),
    db.siteEvent.groupBy({ by: ['visitor'], where: { ...previous, kind: 'lead' } }),
    db.siteEvent.groupBy({
      by: ['visitor'],
      where: { studioId, createdAt: { gte: new Date(now.getTime() - LIVE_WINDOW_MS) } },
    }),
    db.siteEvent.groupBy({
      by: ['kind', 'name', 'visitor'],
      where: { ...inRange, kind: { in: ['assistant', 'lead', 'section'] } },
    }),
    db.siteEvent.groupBy({
      by: ['visitor', 'referrer', 'source', 'campaign', 'device', 'country', 'zone'],
      where: { ...inRange, kind: 'view' },
    }),
    db.siteEvent.groupBy({
      by: ['weekday', 'hour'],
      where: { ...inRange, kind: 'view' },
      _count: { _all: true },
    }),
    db.siteEvent.groupBy({
      by: ['name'],
      where: { ...inRange, kind: 'video' },
      _count: { _all: true },
      _avg: { value: true },
    }),
    db.siteEvent.groupBy({
      by: ['name'],
      where: { ...inRange, kind: 'video', value: { gte: 90 } },
      _count: { _all: true },
    }),
    // Engaged seconds arrive per stretch of visible time; summed per visitor so the average
    // is time per visit.
    db.siteEvent.groupBy({
      by: ['visitor'],
      where: { ...inRange, kind: 'engage' },
      _sum: { value: true },
    }),
    db.siteEvent.groupBy({
      by: ['path'],
      where: { ...inRange, kind: 'view' },
      _count: { _all: true },
    }),
  ]);
  const done = new Map(completed.map((row) => [row.name, row._count._all]));
  return {
    days,
    from,
    to,
    visitorDays: visitorDays.map((row) => ({
      day: row.day,
      visitor: row.visitor,
      views: row._count._all,
    })),
    previous: {
      visitors: previousViews.length,
      views: previousViews.reduce((sum, row) => sum + row._count._all, 0),
      leads: previousLeads.length,
    },
    live: live.length,
    steps: steps.map((row) => ({ kind: row.kind, name: row.name, visitor: row.visitor })),
    audience,
    heat: heat.map((row) => ({ weekday: row.weekday, hour: row.hour, count: row._count._all })),
    videos: plays.map((row) => ({
      name: row.name,
      plays: row._count._all,
      completed: done.get(row.name) ?? 0,
      avgPercent: row._avg.value ?? 0,
    })),
    engagedSeconds: {
      average: engaged.length
        ? engaged.reduce((sum, row) => sum + (row._sum.value ?? 0), 0) / engaged.length
        : 0,
      samples: engaged.length,
    },
    pages: pages.map((row) => ({ path: row.path, views: row._count._all })),
  };
}

/** The same shape with no data, for an admin whose studio does not own the public site. */
export function emptySiteRaw(now: Date, days: number): SiteRaw {
  const { from, to } = rangeDays(now, days);
  return {
    days,
    from,
    to,
    visitorDays: [],
    previous: { visitors: 0, views: 0, leads: 0 },
    live: 0,
    steps: [],
    audience: [],
    heat: [],
    videos: [],
    engagedSeconds: { average: 0, samples: 0 },
    pages: [],
  };
}
