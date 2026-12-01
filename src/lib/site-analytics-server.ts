import 'server-only';
import { db } from './db';
import {
  COUNT_WINDOW_DAYS,
  studioClock,
  studioDayBefore,
  visitorCounts,
  type SitePath,
  type VisitorCounts,
} from './site-analytics';

/** Stores one page view for the visitor: the studio day, the page and the daily key only. */
export async function recordPageView({
  studioId,
  visitor,
  path,
  now,
}: {
  studioId: string;
  visitor: string;
  path: SitePath;
  now: Date;
}) {
  await db.siteEvent.create({
    data: { studioId, ...studioClock(now), visitor, path, kind: 'view' },
  });
}

/** Today's, the last 7 days' and the last 30 days' visitors, for one studio only. */
export async function loadVisitorCounts(studioId: string, now: Date): Promise<VisitorCounts> {
  const rows = await db.siteEvent.groupBy({
    by: ['day', 'visitor'],
    where: {
      studioId,
      kind: 'view',
      day: { gte: studioDayBefore(now, COUNT_WINDOW_DAYS - 1), lte: studioDayBefore(now, 0) },
    },
  });
  return visitorCounts(rows, now);
}
