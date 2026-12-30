/**
 * Privacy, authorization, validation and confirmation semantics for `/api/nutrition`
 * with the database mocked (covering `MealConfirmation` before and after schema generation).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, studioToday } from '@/lib/studio-operations';
import { emptyWeek } from '@/lib/meal-plan';
import { weekdayIndexForDate } from '@/lib/nutrition';

vi.mock('server-only', () => ({}));

type ConfirmationRow = {
  id: string;
  userId: string;
  date: string;
  slot: string;
  meal: string;
  createdAt: Date;
};

const fx = vi.hoisted(() => ({
  user: { id: 'member-1' } as { id: string } | null,
  profiles: new Map<string, Record<string, unknown>>(),
  confirmations: [] as ConfirmationRow[],
  entries: [] as Record<string, unknown>[],
  audits: [] as { actorId: string; targetId: string; action: string }[],
  accessAllowed: new Set<string>(),
}));

const mockTx = {
  nutritionProfile: {
    findUnique: async ({ where }: { where: { userId: string } }) =>
      fx.profiles.get(where.userId) ?? null,
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { userId: string };
      create: Record<string, unknown>;
      update: Record<string, unknown>;
    }) => {
      const existing = fx.profiles.get(where.userId);
      const next = existing
        ? { ...existing, ...update, updatedAt: new Date() }
        : {
            shareWithCoach: false,
            calories: null,
            protein: null,
            waterMl: null,
            preferences: '',
            guidance: '',
            weeklyMeals: null,
            ...create,
            updatedAt: new Date(),
          };
      fx.profiles.set(where.userId, next);
      return next;
    },
  },
  nutritionEntry: {
    findMany: async () => fx.entries,
    findUnique: async () => null,
    count: async () => 0,
    upsert: async () => ({}),
    deleteMany: async () => ({ count: 0 }),
  },
  mealConfirmation: {
    findMany: async ({
      where,
    }: {
      where: { userId: string; date: { gte: string; lte: string } };
    }) =>
      fx.confirmations
        .filter(
          (row) =>
            row.userId === where.userId && row.date >= where.date.gte && row.date <= where.date.lte,
        )
        .sort(
          (a, b) => b.date.localeCompare(a.date) || b.createdAt.getTime() - a.createdAt.getTime(),
        ),
    upsert: async ({
      where,
      create,
      update,
    }: {
      where: { userId_date_slot: { userId: string; date: string; slot: string } };
      create: Omit<ConfirmationRow, 'id' | 'createdAt'>;
      update: { meal: string };
    }) => {
      const key = where.userId_date_slot;
      const existing = fx.confirmations.find(
        (row) => row.userId === key.userId && row.date === key.date && row.slot === key.slot,
      );
      if (existing) {
        existing.meal = update.meal;
        return existing;
      }
      const created: ConfirmationRow = {
        id: `mc-${fx.confirmations.length + 1}`,
        ...create,
        createdAt: new Date('2026-12-30T03:00:00.000Z'),
      };
      fx.confirmations.push(created);
      return created;
    },
    deleteMany: async ({ where }: { where: { userId: string; date: string; slot: string } }) => {
      const before = fx.confirmations.length;
      fx.confirmations = fx.confirmations.filter(
        (row) =>
          !(row.userId === where.userId && row.date === where.date && row.slot === where.slot),
      );
      return { count: before - fx.confirmations.length };
    },
  },
  auditEvent: {
    create: async ({ data }: { data: { actorId: string; targetId: string; action: string } }) => {
      fx.audits.push(data);
      return data;
    },
  },
};

vi.mock('@/lib/db', () => ({
  db: {
    rateLimit: { upsert: async () => ({ count: 1 }) },
    $transaction: async <T>(fn: (tx: typeof mockTx) => Promise<T>) => fn(mockTx),
  },
  databaseProvider: () => 'sqlite',
  isSqliteDatabase: () => true,
}));

vi.mock('@/lib/energy-server', () => ({
  loadBurned: async () => ({}),
}));

vi.mock('@/lib/nutrition-access', () => ({
  requireNutritionAccess: async (actorId: string, userId: string) => {
    if (actorId === userId) return;
    if (fx.accessAllowed.has(`${actorId}:${userId}`)) return;
    const { ApiError } = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
    throw new ApiError(404, 'This nutrition journal is not shared with you.');
  },
}));

vi.mock('@/lib/security', async (original) => {
  const actual = await original<typeof import('@/lib/security')>();
  return {
    ...actual,
    requireUser: async () => {
      if (!fx.user) throw new actual.ApiError(401, 'Please sign in to continue.');
      return fx.user;
    },
  };
});

const getRoute = async (query = '') =>
  (await import('../src/app/api/nutrition/route')).GET(
    new Request(`http://localhost:3000/api/nutrition${query}`, { method: 'GET' }),
  );

const postRoute = async (body: unknown) =>
  (await import('../src/app/api/nutrition/route')).POST(
    new Request('http://localhost:3000/api/nutrition', {
      method: 'POST',
      headers: {
        origin: 'http://localhost:3000',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
    }),
  );

beforeEach(async () => {
  fx.user = { id: 'member-1' };
  fx.profiles = new Map();
  fx.confirmations = [];
  fx.entries = [];
  fx.audits = [];
  fx.accessAllowed = new Set();
  (await import('@/lib/security')).resetRateWindows();
});

describe('/api/nutrition confirmations, times and privacy', () => {
  it('requires authentication and rejects invalid journal dates', async () => {
    fx.user = null;
    expect((await getRoute()).status).toBe(401);
    expect((await postRoute({ action: 'sharing', shareWithCoach: false })).status).toBe(401);
    fx.user = { id: 'member-1' };
    expect((await getRoute('?date=2026-02-30')).status).toBe(400);
  });

  it('saves normalized meal times and lets only the member confirm matching planned meals', async () => {
    const today = studioToday();
    const dayIndex = weekdayIndexForDate(today);
    const week = emptyWeek();
    week[dayIndex].Breakfast = '  2 idli, 1 cup sambar  ';
    week[dayIndex].times = { Breakfast: '08:00' };

    const savedPlan = await postRoute({ action: 'mealPlan', userId: 'member-1', week });
    expect(savedPlan.status).toBe(200);
    expect(savedPlan.headers.get('cache-control')).toBe('private, no-store');

    const stored = fx.profiles.get('member-1')!.weeklyMeals as typeof week;
    expect(stored[dayIndex].Breakfast).toBe('2 idli, 1 cup sambar');
    expect(stored[dayIndex].times).toEqual({ Breakfast: '08:00' });

    // Confirm is idempotent and stores the trimmed server-side meal string.
    expect(
      (
        await postRoute({
          action: 'confirmMeal',
          date: today,
          slot: 'Breakfast',
          meal: '  2 idli, 1 cup sambar  ',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await postRoute({
          action: 'confirmMeal',
          date: today,
          slot: 'Breakfast',
          meal: '2 idli, 1 cup sambar',
        })
      ).status,
    ).toBe(200);
    expect(fx.confirmations).toHaveLength(1);
    expect(fx.confirmations[0]).toMatchObject({
      userId: 'member-1',
      date: today,
      slot: 'Breakfast',
      meal: '2 idli, 1 cup sambar',
    });

    const response = await getRoute(`?date=${today}`);
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const data = await response.json();
    expect(data.confirmations).toHaveLength(1);
    expect(data.adherence).toMatchObject({ planned: 1, confirmed: 1, percent: 100 });
    expect(data.profile.weeklyMeals[dayIndex].times).toEqual({ Breakfast: '08:00' });
    // Audit rows never copy meal text.
    expect(JSON.stringify(fx.audits)).not.toContain('idli');

    // Unconfirm is idempotent and clears reported adherence.
    expect(
      (await postRoute({ action: 'unconfirmMeal', date: today, slot: 'Breakfast' })).status,
    ).toBe(200);
    expect(
      (await postRoute({ action: 'unconfirmMeal', date: today, slot: 'Breakfast' })).status,
    ).toBe(200);
    expect(fx.confirmations).toHaveLength(0);
    const after = await (await getRoute(`?date=${today}`)).json();
    expect(after.adherence).toMatchObject({ planned: 1, confirmed: 0, percent: 0 });
  });

  it('rejects unplanned slots, stale meal text, out-of-range dates and invalid times', async () => {
    const today = studioToday();
    const dayIndex = weekdayIndexForDate(today);
    const week = emptyWeek();
    week[dayIndex].Breakfast = '1 dosa, 1 cup sambar';
    fx.profiles.set('member-1', { userId: 'member-1', shareWithCoach: false, weeklyMeals: week });

    expect(
      (await postRoute({ action: 'confirmMeal', date: today, slot: 'Lunch', meal: '1 cup rice' }))
        .status,
    ).toBe(400);
    expect(
      (
        await postRoute({
          action: 'confirmMeal',
          date: today,
          slot: 'Breakfast',
          meal: '2 idli, 1 cup sambar',
        })
      ).status,
    ).toBe(409);
    expect(
      (
        await postRoute({
          action: 'confirmMeal',
          date: addDays(today, 1),
          slot: 'Breakfast',
          meal: '1 dosa, 1 cup sambar',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await postRoute({
          action: 'confirmMeal',
          date: addDays(today, -367),
          slot: 'Breakfast',
          meal: '1 dosa, 1 cup sambar',
        })
      ).status,
    ).toBe(400);
    expect(
      (await postRoute({ action: 'unconfirmMeal', date: addDays(today, 1), slot: 'Breakfast' }))
        .status,
    ).toBe(400);

    const badWeek = emptyWeek();
    badWeek[0].times = { Breakfast: '25:00' };
    expect(
      (await postRoute({ action: 'mealPlan', userId: 'member-1', week: badWeek })).status,
    ).toBe(400);
  });

  it('exposes confirmations and adherence only to permitted coaches and blocks coach confirmations', async () => {
    const today = studioToday();
    const dayIndex = weekdayIndexForDate(today);
    const week = emptyWeek();
    week[dayIndex].Breakfast = '2 idli, 1 cup sambar';
    fx.profiles.set('member-1', { userId: 'member-1', shareWithCoach: true, weeklyMeals: week });
    fx.confirmations.push({
      id: 'mc-1',
      userId: 'member-1',
      date: today,
      slot: 'Breakfast',
      meal: '2 idli, 1 cup sambar',
      createdAt: new Date('2026-12-30T03:00:00.000Z'),
    });

    // Stranger / unshared coach gets 404 with no adherence or confirmation leak.
    fx.user = { id: 'stranger-1' };
    expect((await getRoute(`?userId=member-1&date=${today}`)).status).toBe(404);
    expect((await postRoute({ action: 'mealPlan', userId: 'member-1', week })).status).toBe(404);

    // Permitted coach can read reported adherence, never confirm/unconfirm for the member.
    fx.user = { id: 'coach-1' };
    fx.accessAllowed.add('coach-1:member-1');
    const coachView = await getRoute(`?userId=member-1&date=${today}`);
    expect(coachView.status).toBe(200);
    const data = await coachView.json();
    expect(data.canEditJournal).toBe(false);
    expect(data.adherence).toMatchObject({ planned: 1, confirmed: 1, percent: 100 });
    expect(data.confirmations).toHaveLength(1);

    // Extra userId is rejected with 400 (cannot confirm/unconfirm on another person's behalf).
    expect(
      (
        await postRoute({
          action: 'confirmMeal',
          userId: 'member-1',
          date: today,
          slot: 'Breakfast',
          meal: '2 idli, 1 cup sambar',
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await postRoute({
          action: 'unconfirmMeal',
          userId: 'member-1',
          date: today,
          slot: 'Breakfast',
        })
      ).status,
    ).toBe(400);

    // Even without userId, coach's call targets only coach-1, never member-1.
    expect(
      (await postRoute({ action: 'unconfirmMeal', date: today, slot: 'Breakfast' })).status,
    ).toBe(200);
    expect(fx.confirmations).toHaveLength(1);
    expect(fx.confirmations[0]!.userId).toBe('member-1');
  });

  it('handles malformed stored weeklyMeals JSON safely without crashing GET', async () => {
    fx.profiles.set('member-1', {
      userId: 'member-1',
      shareWithCoach: false,
      weeklyMeals: { legacy: 'broken' },
    });
    const res = await getRoute(`?date=${studioToday()}`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.profile.weeklyMeals).toBeNull();
    expect(data.adherence).toMatchObject({ planned: 0, confirmed: 0, percent: null });
  });
});
