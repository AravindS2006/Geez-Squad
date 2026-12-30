import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));

import {
  decodePlanHistoryCursor,
  encodePlanHistoryCursor,
  parsePlanVersionBlocks,
  planHistoryQuerySchema,
  planVersionView,
  referencedCustomExerciseIds,
} from '../src/lib/plan-history';

const fx = vi.hoisted(() => ({
  user: { id: 'actor-1', role: 'coach', email: 'coach@example.test' } as {
    id: string;
    role: string;
    email: string;
  } | null,
  access: {
    studio: { id: 'studio-1', name: 'Studio One' },
    admin: false,
    coach: true,
    trainee: false,
    role: 'coach' as const,
  } as {
    studio: { id: string; name: string };
    admin: boolean;
    coach: boolean;
    trainee: boolean;
    role: 'admin' | 'coach' | 'trainee';
  } | null,
  traineeSince: new Date('2026-11-01T00:00:00.000Z') as Date | null,
  traineeAccessError: null as { status: number; message: string } | null,
  body: null as unknown,
  rateLimit: vi.fn(async () => {}),
  planVersions: [] as Array<{
    id: string;
    studioId: string;
    userId: string;
    planId: string;
    name: string;
    blocks: unknown;
    assignedAt: Date;
    assignedById: string;
  }>,
  planAssignment: null as { planId: string; assignedAt: Date } | null,
  membership: { id: 'mem-1', studioId: 'studio-1', userId: 'trainee-1' } as {
    id: string;
    studioId: string;
    userId: string;
  } | null,
  workoutPlan: null as {
    id: string;
    studioId: string;
    name: string;
    description: string;
    blocks: unknown;
  } | null,
  authors: [] as Array<{ id: string; name: string }>,
  customExercises: [] as Array<{
    id: string;
    studioId: string;
    name: string;
    equipment: string;
    instructions: string;
    targetUnit: string;
  }>,
  auditEvents: [] as Array<Record<string, unknown>>,
  assignmentUpserts: [] as Array<Record<string, unknown>>,
  assignmentDeletes: [] as Array<Record<string, unknown>>,
  versionCreates: [] as Array<Record<string, unknown>>,
  versionDeletes: [] as Array<Record<string, unknown>>,
  lastVersionQuery: null as Record<string, unknown> | null,
  lastCustomQuery: null as Record<string, unknown> | null,
  versionSeq: 0,
}));

const makeTx = () => ({
  rateLimit: { upsert: async () => ({ count: 1 }) },
  membership: {
    findUnique: vi.fn(
      async ({ where }: { where: { studioId_userId: { studioId: string; userId: string } } }) =>
        fx.membership &&
        fx.membership.studioId === where.studioId_userId.studioId &&
        fx.membership.userId === where.studioId_userId.userId
          ? fx.membership
          : null,
    ),
  },
  workoutPlan: {
    findFirst: vi.fn(async ({ where }: { where: { id: string; studioId: string } }) =>
      fx.workoutPlan && fx.workoutPlan.id === where.id && fx.workoutPlan.studioId === where.studioId
        ? fx.workoutPlan
        : null,
    ),
  },
  planAssignment: {
    findUnique: vi.fn(async () => fx.planAssignment),
    upsert: vi.fn(async (args: Record<string, unknown>) => {
      fx.assignmentUpserts.push(args);
      const data = (args.create ?? args.update) as { planId: string; assignedAt: Date };
      fx.planAssignment = { planId: data.planId, assignedAt: data.assignedAt };
      return fx.planAssignment;
    }),
    deleteMany: vi.fn(async (args: Record<string, unknown>) => {
      fx.assignmentDeletes.push(args);
      fx.planAssignment = null;
      return { count: 1 };
    }),
  },
  planVersion: {
    findMany: vi.fn(async (args: Record<string, unknown>) => {
      fx.lastVersionQuery = args;
      return fx.planVersions;
    }),
    create: vi.fn(async (args: { data: Record<string, unknown> }) => {
      fx.versionCreates.push(args.data);
      fx.versionSeq += 1;
      const created = {
        id: `pv-${fx.versionSeq}`,
        studioId: String(args.data.studioId),
        userId: String(args.data.userId),
        planId: String(args.data.planId),
        name: String(args.data.name),
        blocks: args.data.blocks,
        assignedAt: args.data.assignedAt as Date,
        assignedById: String(args.data.assignedById),
      };
      fx.planVersions.unshift(created);
      return created;
    }),
    delete: vi.fn(async (args: Record<string, unknown>) => {
      fx.versionDeletes.push(args);
    }),
    deleteMany: vi.fn(async (args: Record<string, unknown>) => {
      fx.versionDeletes.push(args);
      return { count: 0 };
    }),
  },
  user: {
    findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
      fx.authors.filter((a) => where.id.in.includes(a.id)),
    ),
  },
  customExercise: {
    findMany: vi.fn(async (args: { where: { studioId: string; id: { in: string[] } } }) => {
      fx.lastCustomQuery = args;
      return fx.customExercises.filter(
        (c) => c.studioId === args.where.studioId && args.where.id.in.includes(c.id),
      );
    }),
  },
  auditEvent: {
    create: vi.fn(async (args: { data: Record<string, unknown> }) => {
      fx.auditEvents.push(args.data);
      return args.data;
    }),
  },
});

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: async <T>(fn: (tx: ReturnType<typeof makeTx>) => Promise<T>) => fn(makeTx()),
    rateLimit: { upsert: async () => ({ count: 1 }) },
  },
  databaseProvider: () => 'sqlite',
  isSqliteDatabase: () => true,
}));
vi.mock('@/lib/metrics-write', () => ({
  writeMetrics: async <T>(fn: () => Promise<T>) => fn(),
}));
vi.mock('@/lib/security', async (original) => {
  const actual = await original<typeof import('@/lib/security')>();
  return {
    ...actual,
    requireUser: async () => {
      if (!fx.user) throw new actual.ApiError(401, 'Please sign in to continue.');
      return fx.user;
    },
    readJson: async () => fx.body,
    rateLimit: fx.rateLimit,
  };
});
vi.mock('@/lib/studio-access', () => ({
  studioAccess: vi.fn(async () => fx.access),
  requireStudio: vi.fn(async () => {
    if (!fx.access?.coach) {
      const { ApiError } = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
      throw new ApiError(403, 'An active studio coaching role is required.');
    }
    return fx.access;
  }),
  requireTraineeAccess: vi.fn(async () => {
    if (fx.traineeAccessError) {
      const { ApiError } = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
      throw new ApiError(fx.traineeAccessError.status, fx.traineeAccessError.message);
    }
    if (!fx.access?.coach) {
      const { ApiError } = await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
      throw new ApiError(403, 'An active studio coaching role is required.');
    }
    return {
      access: fx.access,
      member: { id: 'sm-1' },
      since: fx.access.admin ? null : fx.traineeSince,
    };
  }),
  classPermissions: vi.fn(),
  grantTrainee: vi.fn(),
}));
vi.mock('next/server', async (original) => {
  const actual = await original<typeof import('next/server')>();
  return { ...actual, after: vi.fn() };
});
vi.mock('@/lib/teaching-availability', () => ({
  requirePhysicalClassAvailability: vi.fn(),
}));

beforeEach(() => {
  fx.user = { id: 'coach-1', role: 'coach', email: 'coach@example.test' };
  fx.access = {
    studio: { id: 'studio-1', name: 'Studio One' },
    admin: false,
    coach: true,
    trainee: false,
    role: 'coach',
  };
  fx.traineeSince = new Date('2026-11-01T00:00:00.000Z');
  fx.traineeAccessError = null;
  fx.body = null;
  fx.rateLimit.mockClear();
  fx.planVersions = [];
  fx.planAssignment = null;
  fx.membership = { id: 'mem-1', studioId: 'studio-1', userId: 'trainee-1' };
  fx.workoutPlan = {
    id: 'plan-1',
    studioId: 'studio-1',
    name: 'Strength A',
    description: 'Full body',
    blocks: [{ exercise: 'squat', sets: 3, reps: 10, rest: 60, loadKg: 20, loadBasis: 'total' }],
  };
  fx.authors = [
    { id: 'coach-1', name: 'Coach One' },
    { id: 'coach-2', name: 'Coach Two' },
  ];
  fx.customExercises = [
    {
      id: 'custom:sled-push',
      studioId: 'studio-1',
      name: 'Sled push',
      equipment: 'Sled',
      instructions: 'Drive low.',
      targetUnit: 'seconds',
    },
    {
      id: 'custom:unused',
      studioId: 'studio-1',
      name: 'Unused secret drill',
      equipment: 'Mat',
      instructions: 'Unused.',
      targetUnit: 'reps',
    },
  ];
  fx.auditEvents = [];
  fx.assignmentUpserts = [];
  fx.assignmentDeletes = [];
  fx.versionCreates = [];
  fx.versionDeletes = [];
  fx.lastVersionQuery = null;
  fx.lastCustomQuery = null;
  fx.versionSeq = 0;
});

describe('plan-history helpers', () => {
  it('validates query parameters strictly', () => {
    expect(planHistoryQuerySchema.parse({})).toEqual({ limit: 20 });
    expect(planHistoryQuerySchema.parse({ userId: 'u1', limit: '10' })).toEqual({
      userId: 'u1',
      limit: 10,
    });
    expect(() => planHistoryQuerySchema.parse({ userId: '' })).toThrow();
    expect(() => planHistoryQuerySchema.parse({ limit: '0' })).toThrow();
    expect(() => planHistoryQuerySchema.parse({ limit: '101' })).toThrow();
  });

  it('round-trips valid cursors and rejects malformed ones', () => {
    const at = new Date('2026-12-15T10:20:30.456Z');
    const token = encodePlanHistoryCursor({ id: 'pv-1', assignedAt: at });
    expect(decodePlanHistoryCursor(token)).toEqual({ id: 'pv-1', at });
    expect(decodePlanHistoryCursor('not-valid')).toBeNull();
    expect(
      decodePlanHistoryCursor(
        Buffer.from(JSON.stringify({ id: '', at: at.toISOString() })).toString('base64url'),
      ),
    ).toBeNull();
    expect(
      decodePlanHistoryCursor(
        Buffer.from(JSON.stringify({ id: 'pv-1', at: '2026-12-15' })).toString('base64url'),
      ),
    ).toBeNull();
    expect(
      decodePlanHistoryCursor(
        Buffer.from(JSON.stringify({ id: 'x'.repeat(101), at: at.toISOString() })).toString(
          'base64url',
        ),
      ),
    ).toBeNull();
  });

  it('defensively parses frozen blocks and omits invalid items', () => {
    expect(
      parsePlanVersionBlocks([
        {
          id: 'b1',
          exercise: 'squat',
          sets: 4,
          reps: 8,
          rest: 90,
          loadKg: 40,
          loadBasis: 'total',
          armMode: 'both',
          targetUnit: 'reps',
          extra: 'ignored',
        },
        { exercise: 'bad', sets: 0, reps: 8, rest: 0 },
        { exercise: 'bad2', sets: 2, reps: 5, rest: -1 },
        null,
      ]),
    ).toEqual([
      {
        id: 'b1',
        exercise: 'squat',
        sets: 4,
        reps: 8,
        rest: 90,
        loadKg: 40,
        loadBasis: 'total',
        armMode: 'both',
        targetUnit: 'reps',
      },
    ]);
    expect(parsePlanVersionBlocks('not-an-array')).toEqual([]);
  });

  it('omits assignedById and falls back to Former coach', () => {
    const view = planVersionView(
      {
        id: 'pv-1',
        planId: 'plan-1',
        name: 'Mobility',
        blocks: [{ exercise: 'plank', sets: 3, reps: 30, rest: 45, targetUnit: 'seconds' }],
        assignedAt: new Date('2026-12-01T09:00:00.000Z'),
        assignedById: 'deleted-coach',
      },
      new Map([['coach-1', 'Coach One']]),
      false,
    );
    expect(view).toEqual({
      id: 'pv-1',
      planId: 'plan-1',
      name: 'Mobility',
      blocks: [{ exercise: 'plank', sets: 3, reps: 30, rest: 45, targetUnit: 'seconds' }],
      assignedAt: '2026-12-01T09:00:00.000Z',
      assignedByName: 'Former coach',
      current: false,
    });
    expect('assignedById' in view).toBe(false);
    expect([
      ...referencedCustomExerciseIds([
        {
          ...view,
          blocks: [{ exercise: 'custom:sled-push' as never, sets: 3, reps: 20, rest: 60 }],
        },
      ]),
    ]).toEqual(['custom:sled-push']);
  });
});

describe('GET /api/plan-history', () => {
  const get = async (query = '') =>
    (await import('../src/app/api/plan-history/route')).GET(
      new Request(`http://localhost:3000/api/plan-history${query}`),
    );

  it('requires authentication and validates query/cursor', async () => {
    fx.user = null;
    expect((await get()).status).toBe(401);
    fx.user = { id: 'trainee-1', role: 'trainee', email: 't@example.test' };
    expect((await get('?userId=')).status).toBe(400);
    expect((await get('?limit=200')).status).toBe(400);
    expect((await get('?cursor=bad-cursor')).status).toBe(400);
  });

  it('returns empty history for self with no active studio without querying planVersion', async () => {
    fx.user = { id: 'trainee-1', role: 'trainee', email: 't@example.test' };
    fx.access = null;
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    expect(await response.json()).toEqual({
      versions: [],
      customExercises: [],
      nextCursor: null,
    });
    expect(fx.lastVersionQuery).toBeNull();
  });

  it('lets a trainee view their full current-studio history and marks only the matching active plan as current', async () => {
    const t2 = new Date('2026-12-20T08:00:00.000Z');
    const t1 = new Date('2026-10-15T08:00:00.000Z');
    fx.user = { id: 'trainee-1', role: 'trainee', email: 't@example.test' };
    fx.access = {
      studio: { id: 'studio-1', name: 'Studio One' },
      admin: false,
      coach: false,
      trainee: true,
      role: 'trainee',
    };
    fx.planAssignment = { planId: 'plan-2', assignedAt: t2 };
    fx.planVersions = [
      {
        id: 'pv-2',
        studioId: 'studio-1',
        userId: 'trainee-1',
        planId: 'plan-2',
        name: 'Strength B',
        blocks: [{ id: 'b2', exercise: 'custom:sled-push', sets: 4, reps: 20, rest: 60 }],
        assignedAt: t2,
        assignedById: 'coach-2',
      },
      {
        id: 'pv-1',
        studioId: 'studio-1',
        userId: 'trainee-1',
        planId: 'plan-1',
        name: 'Strength A',
        blocks: [{ id: 'b1', exercise: 'squat', sets: 3, reps: 10, rest: 60 }],
        assignedAt: t1,
        assignedById: 'gone-coach',
      },
    ];
    const response = await get('?userId=trainee-1');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('private, no-store');
    const body = await response.json();
    expect(fx.lastVersionQuery).toMatchObject({
      where: { AND: [{ studioId: 'studio-1', userId: 'trainee-1' }] },
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
    });
    expect(
      body.versions.map((v: { id: string; current: boolean; assignedByName: string }) => [
        v.id,
        v.current,
        v.assignedByName,
      ]),
    ).toEqual([
      ['pv-2', true, 'Coach Two'],
      ['pv-1', false, 'Former coach'],
    ]);
    expect(body.versions[0]).not.toHaveProperty('assignedById');
    expect(body.customExercises.map((e: { id: string }) => e.id)).toEqual(['custom:sled-push']);
    expect(fx.lastCustomQuery).toMatchObject({
      where: { studioId: 'studio-1', id: { in: ['custom:sled-push'] } },
    });
  });

  it('scopes a primary coach to assignedAt >= since and wraps pagination cursor inside AND', async () => {
    const cursorDate = new Date('2026-12-10T00:00:00.000Z');
    const cursor = encodePlanHistoryCursor({ id: 'pv-9', assignedAt: cursorDate });
    fx.planVersions = [
      {
        id: 'pv-2',
        studioId: 'studio-1',
        userId: 'trainee-1',
        planId: 'plan-2',
        name: 'Phase 2',
        blocks: [{ id: 'b2', exercise: 'squat', sets: 3, reps: 8, rest: 90 }],
        assignedAt: new Date('2026-12-05T00:00:00.000Z'),
        assignedById: 'coach-1',
      },
      {
        id: 'pv-1',
        studioId: 'studio-1',
        userId: 'trainee-1',
        planId: 'plan-1',
        name: 'Phase 1',
        blocks: [{ id: 'b1', exercise: 'pushup', sets: 3, reps: 10, rest: 60 }],
        assignedAt: new Date('2026-11-20T00:00:00.000Z'),
        assignedById: 'coach-1',
      },
    ];
    const response = await get(`?userId=trainee-1&limit=1&cursor=${encodeURIComponent(cursor)}`);
    expect(response.status).toBe(200);
    expect(fx.lastVersionQuery).toEqual({
      where: {
        AND: [
          {
            studioId: 'studio-1',
            userId: 'trainee-1',
            assignedAt: { gte: fx.traineeSince },
          },
          {
            OR: [
              { assignedAt: { lt: cursorDate } },
              { assignedAt: cursorDate, id: { lt: 'pv-9' } },
            ],
          },
        ],
      },
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: 2,
    });
    const body = await response.json();
    expect(body.versions).toHaveLength(1);
    expect(body.versions[0].id).toBe('pv-2');
    expect(body.versions[0].current).toBe(false);
    expect(decodePlanHistoryCursor(body.nextCursor)).toEqual({
      id: 'pv-2',
      at: new Date('2026-12-05T00:00:00.000Z'),
    });
  });

  it('gives studio admins full studio history with no assignedAt floor', async () => {
    fx.access = {
      studio: { id: 'studio-1', name: 'Studio One' },
      admin: true,
      coach: true,
      trainee: false,
      role: 'admin',
    };
    await get('?userId=trainee-1');
    expect(fx.lastVersionQuery).toMatchObject({
      where: { AND: [{ studioId: 'studio-1', userId: 'trainee-1' }] },
    });
  });

  it('blocks trainees reading others (403) and unassigned or cross-studio actors (404)', async () => {
    fx.user = { id: 'trainee-1', role: 'trainee', email: 't1@example.test' };
    fx.access = {
      studio: { id: 'studio-1', name: 'Studio One' },
      admin: false,
      coach: false,
      trainee: true,
      role: 'trainee',
    };
    expect((await get('?userId=trainee-2')).status).toBe(403);
    expect(fx.lastVersionQuery).toBeNull();

    fx.access = null;
    expect((await get('?userId=trainee-2')).status).toBe(403);
    expect(fx.lastVersionQuery).toBeNull();

    fx.user = { id: 'coach-other', role: 'coach', email: 'other@example.test' };
    fx.access = {
      studio: { id: 'studio-2', name: 'Studio Two' },
      admin: true,
      coach: true,
      trainee: false,
      role: 'admin',
    };
    fx.traineeAccessError = { status: 404, message: 'This trainee is not assigned to you.' };
    expect((await get('?userId=trainee-1')).status).toBe(404);
    expect(fx.lastVersionQuery).toBeNull();
  });
});

describe('POST /api/command assignPlan', () => {
  const post = async (body: Record<string, unknown>) => {
    fx.body = body;
    return (await import('../src/app/api/command/route')).POST(
      new Request('http://localhost:3000/api/command', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
      }),
    );
  };

  it('snapshots the plan with frozen block ids and matching assignedAt on assignment', async () => {
    const response = await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({ ok: true, versionId: 'pv-1' });
    expect(fx.assignmentUpserts).toHaveLength(1);
    expect(fx.versionCreates).toHaveLength(1);
    const snap = fx.versionCreates[0]!;
    expect(snap).toMatchObject({
      studioId: 'studio-1',
      userId: 'trainee-1',
      planId: 'plan-1',
      name: 'Strength A',
      assignedById: 'coach-1',
      blocks: [
        {
          id: 'plan-1:0',
          exercise: 'squat',
          sets: 3,
          reps: 10,
          rest: 60,
          loadKg: 20,
          loadBasis: 'total',
        },
      ],
    });
    expect(snap.assignedAt).toEqual(fx.planAssignment?.assignedAt);
    expect(fx.auditEvents).toEqual([
      {
        actorId: 'coach-1',
        action: 'assignPlan',
        targetId: 'trainee-1',
        detailsJson: { planId: 'plan-1', planVersionId: 'pv-1' },
      },
    ]);

    // Edit plan and reassign: creates a new snapshot without mutating the first one.
    fx.workoutPlan = {
      ...fx.workoutPlan!,
      name: 'Strength A v2',
      blocks: [{ id: 'explicit-1', exercise: 'pushup', sets: 4, reps: 12, rest: 45 }],
    };
    const second = await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ ok: true, versionId: 'pv-2' });
    expect(fx.versionCreates).toHaveLength(2);
    expect(fx.versionCreates[0]!.name).toBe('Strength A');
    expect(fx.versionCreates[1]!.name).toBe('Strength A v2');
    expect(fx.versionCreates[1]!.blocks).toEqual([
      { id: 'explicit-1', exercise: 'pushup', sets: 4, reps: 12, rest: 45 },
    ]);
  });

  it('preserves PlanVersion history when unassigning a plan', async () => {
    await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' });
    const response = await post({ action: 'assignPlan', userId: 'trainee-1', planId: null });
    expect(response.status).toBe(200);
    expect(fx.assignmentDeletes).toHaveLength(1);
    expect(fx.versionDeletes).toHaveLength(0);
    expect(fx.planVersions).toHaveLength(1);
    expect(fx.auditEvents.at(-1)).toEqual({
      actorId: 'coach-1',
      action: 'unassignPlan',
      targetId: 'trainee-1',
    });
  });

  it('refuses cross-studio plans, foreign members, and unauthorized actors with zero writes', async () => {
    fx.workoutPlan = { ...fx.workoutPlan!, studioId: 'studio-2' };
    expect(
      (await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' })).status,
    ).toBe(404);
    expect(fx.assignmentUpserts).toHaveLength(0);
    expect(fx.versionCreates).toHaveLength(0);

    fx.workoutPlan = { ...fx.workoutPlan!, studioId: 'studio-1' };
    fx.membership = null;
    expect(
      (await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' })).status,
    ).toBe(404);
    expect(fx.assignmentUpserts).toHaveLength(0);
    expect(fx.versionCreates).toHaveLength(0);

    fx.membership = { id: 'mem-1', studioId: 'studio-1', userId: 'trainee-1' };
    fx.traineeAccessError = { status: 404, message: 'This trainee is not assigned to you.' };
    expect(
      (await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' })).status,
    ).toBe(404);
    expect(fx.assignmentUpserts).toHaveLength(0);
    expect(fx.versionCreates).toHaveLength(0);

    fx.traineeAccessError = null;
    fx.access = {
      studio: { id: 'studio-1', name: 'Studio One' },
      admin: false,
      coach: false,
      trainee: true,
      role: 'trainee',
    };
    expect(
      (await post({ action: 'assignPlan', userId: 'trainee-1', planId: 'plan-1' })).status,
    ).toBe(403);
    expect(fx.assignmentUpserts).toHaveLength(0);
    expect(fx.versionCreates).toHaveLength(0);
  });
});
