import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { questMonthWindow, studioDayKey } from '@/lib/quest-participation';

vi.mock('server-only', () => ({}));

type StoredRow = {
  userId: string;
  month: string;
  progress: unknown;
  updatedAt: Date;
};

const fx = vi.hoisted(() => {
  const state = {
    user: { id: 'member-1' } as { id: string } | null,
    rows: new Map<string, StoredRow>(),
    audits: [] as { actorId: string; targetId: string; action: string; detailsJson?: unknown }[],
    rateCount: new Map<string, number>(),
  };
  const keyOf = (userId: string, month: string) => `${userId}:${month}`;
  const tx = {
    questProgress: {
      findUnique: async ({
        where,
      }: {
        where: { userId_month: { userId: string; month: string } };
      }) => {
        const { userId, month } = where.userId_month;
        return state.rows.get(keyOf(userId, month)) ?? null;
      },
      upsert: async ({
        where,
        create,
        update,
      }: {
        where: { userId_month: { userId: string; month: string } };
        create: { userId: string; month: string; progress: unknown };
        update: { progress: unknown };
      }) => {
        const { userId, month } = where.userId_month;
        const key = keyOf(userId, month);
        const existing = state.rows.get(key);
        const next: StoredRow = {
          userId,
          month,
          progress: existing ? update.progress : create.progress,
          updatedAt: new Date('2026-12-10T06:00:00.000Z'),
        };
        state.rows.set(key, next);
        return next;
      },
      deleteMany: async ({ where }: { where: { userId: string; month: string } }) => {
        const key = keyOf(where.userId, where.month);
        if (state.rows.has(key)) {
          state.rows.delete(key);
          return { count: 1 };
        }
        return { count: 0 };
      },
    },
    auditEvent: {
      create: async ({
        data,
      }: {
        data: { actorId: string; targetId: string; action: string; detailsJson?: unknown };
      }) => {
        state.audits.push(data);
        return data;
      },
    },
  };
  return { ...state, keyOf, tx };
});

vi.mock('@/lib/db', () => ({
  databaseProvider: () => 'sqlite',
  db: {
    questProgress: fx.tx.questProgress,
    rateLimit: {
      upsert: async ({ where }: { where: { key: string } }) => {
        const next = (fx.rateCount.get(where.key) ?? 0) + 1;
        fx.rateCount.set(where.key, next);
        return { count: next };
      },
    },
    $transaction: async <T>(fn: (tx: typeof fx.tx) => Promise<T>) => fn(fx.tx),
  },
}));

const rowKey = fx.keyOf;

vi.mock('@/lib/security', async () => {
  const actual = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
  return {
    ...actual,
    requireUser: async () => {
      if (!fx.user) throw new actual.ApiError(401, 'Please sign in to continue.');
      return fx.user;
    },
  };
});

import { DELETE, GET, PUT } from '@/app/api/quest-progress/route';

const ORIGIN = 'http://localhost:3000';

describe('/api/quest-progress', () => {
  const fixedNow = new Date('2026-12-10T06:00:00.000Z');
  const month = questMonthWindow(fixedNow).month;
  const today = studioDayKey(fixedNow);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(fixedNow);
    fx.user = { id: 'member-1' };
    fx.rows.clear();
    fx.audits.length = 0;
    fx.rateCount.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rejects unauthenticated requests with 401 and foreign user lookups with 404', async () => {
    fx.user = null;
    const unauthGet = await GET(new Request(`${ORIGIN}/api/quest-progress?month=${month}`));
    expect(unauthGet.status).toBe(401);

    const unauthPut = await PUT(
      new Request(`${ORIGIN}/api/quest-progress`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          mode: 'replace',
          progress: { level: 'beginner', checkedDays: [today], drillsDay: '', drillsDone: [] },
        }),
      }),
    );
    expect(unauthPut.status).toBe(401);

    fx.user = { id: 'member-1' };
    fx.rows.set(rowKey('member-2', month), {
      userId: 'member-2',
      month,
      progress: {
        version: 1,
        month,
        level: 'advanced',
        checkedDays: ['2026-12-01'],
        drillsDay: '',
        drillsDone: [],
      },
      updatedAt: fixedNow,
    });
    const foreignGet = await GET(
      new Request(`${ORIGIN}/api/quest-progress?month=${month}&userId=member-2`),
    );
    expect(foreignGet.status).toBe(404);
    const foreignDelete = await DELETE(
      new Request(`${ORIGIN}/api/quest-progress?month=${month}&userId=member-2`, {
        method: 'DELETE',
        headers: { Origin: ORIGIN },
      }),
    );
    expect(foreignDelete.status).toBe(404);
    expect(fx.rows.has(rowKey('member-2', month))).toBe(true);
  });

  it('persists, merges anonymous progress, and isolates users across devices', async () => {
    // Seed existing account progress from Device A.
    const seedRes = await PUT(
      new Request(`${ORIGIN}/api/quest-progress`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          mode: 'replace',
          progress: {
            level: 'intermediate',
            checkedDays: ['2026-12-02', '2026-12-01'],
            drillsDay: today,
            drillsDone: ['Cat–cow'],
          },
        }),
      }),
    );
    expect(seedRes.status).toBe(200);
    expect(seedRes.headers.get('Cache-Control')).toBe('private, no-store');

    // Merge local anonymous progress from Device B including stale drillsDay.
    const mergeRes = await PUT(
      new Request(`${ORIGIN}/api/quest-progress`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          mode: 'merge',
          progress: {
            level: 'beginner',
            checkedDays: ['2026-12-03', '2026-12-02'],
            drillsDay: '2026-12-09',
            drillsDone: ['Old drill'],
          },
        }),
      }),
    );
    expect(mergeRes.status).toBe(200);
    const mergedBody = await mergeRes.json();
    expect(mergedBody.merged).toBe(true);
    expect(mergedBody.progress).toEqual({
      version: 1,
      month,
      level: 'intermediate',
      checkedDays: ['2026-12-01', '2026-12-02', '2026-12-03'],
      drillsDay: today,
      drillsDone: ['Cat–cow'],
    });

    // Replace intentionally removes a day (must NOT resurrect it).
    const replaceRes = await PUT(
      new Request(`${ORIGIN}/api/quest-progress`, {
        method: 'PUT',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          month,
          mode: 'replace',
          progress: {
            level: 'intermediate',
            checkedDays: ['2026-12-01'],
            drillsDay: '',
            drillsDone: [],
          },
        }),
      }),
    );
    expect(replaceRes.status).toBe(200);

    // Another signed-in user sees null progress (strict per-user scoping).
    fx.user = { id: 'member-2' };
    const otherGet = await GET(new Request(`${ORIGIN}/api/quest-progress?month=${month}`));
    expect(otherGet.status).toBe(200);
    expect((await otherGet.json()).progress).toBeNull();

    // Original user reads updated progress and can delete it cleanly with an audit event.
    fx.user = { id: 'member-1' };
    const ownGet = await GET(new Request(`${ORIGIN}/api/quest-progress?month=${month}`));
    expect((await ownGet.json()).progress.checkedDays).toEqual(['2026-12-01']);

    const delRes = await DELETE(
      new Request(`${ORIGIN}/api/quest-progress?month=${month}`, {
        method: 'DELETE',
        headers: { Origin: ORIGIN },
      }),
    );
    expect(delRes.status).toBe(200);
    expect(await delRes.json()).toEqual({ ok: true, deleted: true, month });
    expect(fx.audits).toContainEqual({
      actorId: 'member-1',
      targetId: 'member-1',
      action: 'questProgress.delete',
      detailsJson: { month },
    });
  });

  it('rejects future months, future dates, mismatched months, extra fields and bad origins', async () => {
    const cases = [
      {
        month: '2027-01',
        mode: 'replace',
        progress: { level: 'beginner', checkedDays: [], drillsDay: '', drillsDone: [] },
      },
      {
        month,
        mode: 'replace',
        progress: {
          level: 'beginner',
          checkedDays: ['2026-12-25'],
          drillsDay: '',
          drillsDone: [],
        },
      },
      {
        month,
        mode: 'replace',
        progress: {
          month: '2026-11',
          level: 'beginner',
          checkedDays: [],
          drillsDay: '',
          drillsDone: [],
        },
      },
      {
        month,
        mode: 'replace',
        userId: 'other-user',
        progress: { level: 'beginner', checkedDays: [], drillsDay: '', drillsDone: [] },
      },
      {
        month,
        mode: 'replace',
        progress: {
          level: 'beginner',
          checkedDays: ['2026-11-30'],
          drillsDay: '',
          drillsDone: [],
        },
      },
    ];
    for (const payload of cases) {
      const res = await PUT(
        new Request(`${ORIGIN}/api/quest-progress`, {
          method: 'PUT',
          headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }),
      );
      expect(res.status).toBe(400);
    }

    const badOriginDelete = await DELETE(
      new Request(`${ORIGIN}/api/quest-progress?month=${month}`, {
        method: 'DELETE',
        headers: { Origin: 'https://evil.example' },
      }),
    );
    expect(badOriginDelete.status).toBe(403);
  });
});
