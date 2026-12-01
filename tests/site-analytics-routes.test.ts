/**
 * The traffic endpoints' privacy and access rules, with the database mocked: what is stored
 * for a beacon (never an address or browser string), what is dropped (opt-outs, bots, other
 * origins, bad input), and that the dashboard only ever reads the admin's own studio.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
const fx = vi.hoisted(() => ({
  created: [] as Record<string, unknown>[][],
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
      createMany: async ({ data }: { data: Record<string, unknown>[] }) => {
        fx.created.push(data);
        return { count: data.length };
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
  return {
    ...actual,
    loadSiteRaw: async (studioId: string, now: Date, days: number) => {
      fx.loaded.push(studioId);
      return actual.emptySiteRaw(now, days);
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
  events: [{ kind: 'view' }, { kind: 'lead', name: 'whatsapp' }],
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

  it('stores the events under an anonymous daily key, never the address or browser', async () => {
    const response = await post(beacon(batch));
    expect(response.status).toBe(204);
    expect(fx.created).toHaveLength(1);
    const rows = fx.created[0]!;
    expect(rows.map((row) => [row.kind, row.name])).toEqual([
      ['view', ''],
      ['lead', 'whatsapp'],
    ]);
    expect(rows[0]).toMatchObject({
      studioId: 'studio-1',
      path: '/',
      referrer: 'Instagram',
      campaign: 'december',
      device: 'phone',
      country: 'AE',
      zone: 'Asia/Dubai',
    });
    expect(String(rows[0]!.visitor)).toHaveLength(22);
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain('203.0.113.7');
    expect(stored).not.toContain('Safari');
    // Same person, same day: same key.
    await post(beacon(batch));
    expect(fx.created[1]![0]!.visitor).toBe(rows[0]!.visitor);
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
    expect((await post(beacon({ ...batch, events: [{ kind: 'login' }] }))).status).toBe(400);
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
    const own = await get('?days=30');
    expect(own.status).toBe(200);
    expect(own.headers.get('cache-control')).toBe('private, no-store');
    const body = await own.json();
    expect(body.landing).toBe(true);
    expect(body.report.days).toBe(30);
    expect(fx.loaded).toEqual(['studio-1']);
    fx.studio = 'studio-2';
    const other = await (await get()).json();
    expect(other.landing).toBe(false);
    expect(other.report.days).toBe(7);
    expect(fx.loaded).toEqual(['studio-1']);
  });
});
