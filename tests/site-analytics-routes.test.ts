/**
 * The visitor endpoints' privacy and access rules, with the database mocked: what is stored
 * for a beacon (the page, the studio day and a daily key; never an address, browser string,
 * referrer or device), what is dropped (opt-outs, bots, other origins, bad input, events that
 * are not views), and that the dashboard only ever reads the admin's own studio.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const fx = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[],
  landing: 'studio-1' as string | null,
  user: { id: 'admin-1' } as { id: string } | null,
  studio: 'studio-1',
  admin: true,
  loaded: [] as string[],
}));
vi.mock('@/lib/db', () => ({
  db: {
    rateLimit: { upsert: async () => ({ count: 1 }) },
    studio: { findFirst: async () => (fx.landing ? { id: fx.landing } : null) },
    siteEvent: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        fx.created.push(data);
        return data;
      },
    },
  },
  databaseProvider: () => 'sqlite',
  isSqliteDatabase: () => true,
}));
vi.mock('@/lib/showcase-server', () => ({ landingStudioId: async () => fx.landing }));
vi.mock('@/lib/studio-access', () => ({
  requireStudio: async (_user: string, permission: string) => {
    if (permission !== 'admin' || !fx.admin) {
      const { ApiError } = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
      throw new ApiError(403, 'Studio admin access is required.');
    }
    return { studio: { id: fx.studio }, admin: true };
  },
}));
vi.mock('@/lib/site-analytics-server', async (original) => {
  const actual = await original<typeof import('@/lib/site-analytics-server')>();
  const { visitorCounts } = await import('@/lib/site-analytics');
  return {
    ...actual,
    loadVisitorCounts: async (studioId: string, now: Date) => {
      fx.loaded.push(studioId);
      return visitorCounts([], now);
    },
  };
});
vi.mock('@/lib/security', async (original) => {
  const actual = await original<typeof import('@/lib/security')>();
  return {
    ...actual,
    requireUser: async () => {
      if (!fx.user) throw new actual.ApiError(401, 'Sign in again.');
      return fx.user;
    },
  };
});

const SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Safari/604.1';
const beacon = (body: unknown, headers: Record<string, string> = {}) =>
  new Request('http://localhost:3000/api/site-events', {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'text/plain;charset=UTF-8',
      'user-agent': SAFARI,
      'x-real-ip': '203.0.113.7',
      'x-vercel-ip-country': 'AE',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const batch = {
  path: '/',
  referrer: 'https://l.instagram.com/',
  utm: { campaign: 'december' },
  zone: 'Asia/Dubai',
  device: 'phone',
  events: [{ kind: 'view' }],
};

beforeEach(async () => {
  fx.created = [];
  fx.loaded = [];
  fx.landing = 'studio-1';
  fx.user = { id: 'admin-1' };
  fx.studio = 'studio-1';
  fx.admin = true;
  (await import('@/lib/security')).resetRateWindows();
});

describe('POST /api/site-events', () => {
  const post = async (request: Request) =>
    (await import('../src/app/api/site-events/route')).POST(request);

  it('stores one view under an anonymous daily key, never the address, browser or source', async () => {
    const response = await post(beacon(batch));
    expect(response.status).toBe(204);
    expect(fx.created).toHaveLength(1);
    const row = fx.created[0]!;
    expect(Object.keys(row).sort()).toEqual(
      ['day', 'hour', 'kind', 'path', 'studioId', 'visitor', 'weekday'].sort(),
    );
    expect(row).toMatchObject({ studioId: 'studio-1', path: '/', kind: 'view' });
    expect(String(row.visitor)).toHaveLength(22);
    const stored = JSON.stringify(fx.created);
    for (const text of ['203.0.113.7', 'Safari', 'instagram', 'december', 'Dubai', 'AE'])
      expect(stored).not.toContain(text);
    // Same person, same day: same key.
    await post(beacon(batch));
    expect(fx.created[1]!.visitor).toBe(row.visitor);
  });
  it('stores nothing for a batch without a page view (an older tab)', async () => {
    const response = await post(beacon({ ...batch, events: [{ kind: 'ping' }] }));
    expect(response.status).toBe(204);
    expect(fx.created).toEqual([]);
  });
  it('records nothing for Do Not Track, Global Privacy Control, bots or headless browsers', async () => {
    for (const headers of <Record<string, string>[]>[
      { dnt: '1' },
      { 'sec-gpc': '1' },
      { 'user-agent': 'Googlebot/2.1' },
      { 'user-agent': 'Mozilla/5.0 HeadlessChrome/131' },
    ])
      expect((await post(beacon(batch, headers))).status).toBe(204);
    expect(fx.created).toEqual([]);
  });
  it('refuses other origins, other content types and bad or oversized input', async () => {
    expect((await post(beacon(batch, { origin: 'https://evil.example' }))).status).toBe(403);
    expect((await post(beacon(batch, { 'content-type': 'application/xml' }))).status).toBe(415);
    expect((await post(beacon('not json'))).status).toBe(400);
    expect((await post(beacon({ ...batch, path: '/app' }))).status).toBe(400);
    expect((await post(beacon({ ...batch, events: [] }))).status).toBe(400);
    expect((await post(beacon({ ...batch, referrer: 'x'.repeat(7000) }))).status).toBe(413);
    expect(fx.created).toEqual([]);
  });
  it('limits one address to a burst per minute', async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 45; i++) statuses.push((await post(beacon(batch))).status);
    expect(statuses.filter((status) => status === 204)).toHaveLength(40);
    expect(statuses.at(-1)).toBe(429);
  });
  it('stores nothing when no studio owns the public site', async () => {
    fx.landing = null;
    expect((await post(beacon(batch))).status).toBe(204);
    expect(fx.created).toEqual([]);
  });
});

describe('GET /api/site-analytics', () => {
  const get = async (query = '') =>
    (await import('../src/app/api/site-analytics/route')).GET(
      new Request(`http://localhost:3000/api/site-analytics${query}`),
    );

  it('needs a signed-in studio admin', async () => {
    fx.user = null;
    expect((await get()).status).toBe(401);
    fx.user = { id: 'coach-1' };
    fx.admin = false;
    expect((await get()).status).toBe(403);
    expect(fx.loaded).toEqual([]);
  });
  it("reads only the admin's own studio, and only when it owns the public site", async () => {
    const own = await get();
    expect(own.status).toBe(200);
    expect(own.headers.get('cache-control')).toBe('private, no-store');
    const body = await own.json();
    expect(body.landing).toBe(true);
    expect(Object.keys(body.visitors).sort()).toEqual(
      ['today', 'visitors30', 'visitors7', 'visitorsToday'].sort(),
    );
    expect(fx.loaded).toEqual(['studio-1']);
    fx.studio = 'studio-2';
    const other = await (await get()).json();
    expect(other.landing).toBe(false);
    expect(other.visitors).toMatchObject({ visitorsToday: 0, visitors7: 0, visitors30: 0 });
    expect(fx.loaded).toEqual(['studio-1']);
  });
});
