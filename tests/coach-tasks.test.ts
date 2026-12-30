import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildDailyHistory,
  buildTaskSuggestions,
  coachTaskCommandSchema,
  compareOpenTasks,
  isTaskInAssignmentWindow,
  isValidIsoDate,
  taskHistoryDate,
  validateTaskDueOn,
  type CoachTaskView,
  type SuggestionSourceClient,
} from '@/lib/coach-tasks';
import { emptyJournal } from '@/lib/daily-check-in';
import type { MobilityScores } from '@/lib/studio-floor';

vi.mock('server-only', () => ({}));

type FakeStudioMember = {
  id: string;
  studioId: string;
  userId: string | null;
  name: string;
  status: string;
  membershipActive: boolean;
  traineeGrantRevoked?: boolean;
  primaryCoach: { coachId: string; assignedAt: Date } | null;
};

type FakeCoachRecord = {
  id: string;
  memberId: string;
  coachId: string;
  kind: string;
  title: string;
  notes: string;
  priority: string;
  dueOn: string | null;
  completedAt: Date | null;
  createdAt: Date;
};

type FakeCheckIn = {
  id: string;
  userId: string;
  energy: number;
  soreness: number;
  effort: number | null;
  sleepHours: number | null;
  bodyweightKg: number | null;
  note: string;
  journal: unknown;
  createdAt: Date;
};

type FakeWorkoutSet = {
  userId: string;
  classId: string | null;
  classStudioId: string | null;
  reps: number;
  holdMs: number;
  startedAt: Date;
  endedAt: Date;
};

type FakeFloorSession = {
  studioId: string;
  memberId: string;
  date: string;
  startedAt: Date;
};

type FakeMobility = {
  id: string;
  studioId: string;
  memberId: string;
  assessedOn: string;
  scores: MobilityScores;
  createdAt: Date;
};

type FakeAudit = { actorId: string; targetId: string; action: string; detailsJson?: unknown };

const fx = vi.hoisted(() => ({
  actor: { id: 'coach-1' } as { id: string } | null,
  activeStudioIds: new Set<string>(['studio-1']),
  coachRoles: new Map<string, 'coach' | 'admin' | 'trainee'>([
    ['studio-1:coach-1', 'coach'],
    ['studio-1:coach-2', 'coach'],
    ['studio-1:admin-1', 'admin'],
    ['studio-1:trainee-1', 'trainee'],
    ['studio-2:coach-2', 'coach'],
  ]),
  hasRecordModel: true,
  members: [] as FakeStudioMember[],
  records: [] as FakeCoachRecord[],
  checkIns: [] as FakeCheckIn[],
  plans: [] as { studioId: string; userId: string }[],
  workoutSets: [] as FakeWorkoutSet[],
  floorSessions: [] as FakeFloorSession[],
  mobility: [] as FakeMobility[],
  audits: [] as FakeAudit[],
  seq: 1,
}));

function matchesOr(row: Record<string, unknown>, clauses: Record<string, unknown>[]): boolean {
  return clauses.some((clause) => matchesWhere(row, clause));
}

function matchesDateFilter(value: unknown, filter: unknown): boolean {
  if (filter instanceof Date) {
    return value instanceof Date && value.getTime() === filter.getTime();
  }
  if (typeof filter === 'object' && filter !== null) {
    const obj = filter as Record<string, unknown>;
    if (value === null || value === undefined) return false;
    const ms =
      value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
    if ('gte' in obj) {
      const target = obj.gte instanceof Date ? obj.gte.getTime() : String(obj.gte);
      if (typeof target === 'number') {
        if (!(ms >= target)) return false;
      } else if (!(String(value) >= target)) return false;
    }
    if ('lte' in obj) {
      const target = obj.lte instanceof Date ? obj.lte.getTime() : String(obj.lte);
      if (typeof target === 'number') {
        if (!(ms <= target)) return false;
      } else if (!(String(value) <= target)) return false;
    }
    if ('lt' in obj) {
      const target = obj.lt instanceof Date ? obj.lt.getTime() : String(obj.lt);
      if (typeof target === 'number') {
        if (!(ms < target)) return false;
      } else if (!(String(value) < target)) return false;
    }
    if ('gt' in obj) {
      const target = obj.gt instanceof Date ? obj.gt.getTime() : String(obj.gt);
      if (typeof target === 'number') {
        if (!(ms > target)) return false;
      } else if (!(String(value) > target)) return false;
    }
    if ('in' in obj && Array.isArray(obj.in)) {
      if (!obj.in.includes(value)) return false;
    }
    if ('not' in obj) {
      if (value === obj.not) return false;
    }
    return true;
  }
  return value === filter;
}

function matchesWhere(row: Record<string, unknown>, where: Record<string, unknown>): boolean {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'OR' && Array.isArray(cond)) {
      if (!matchesOr(row, cond as Record<string, unknown>[])) return false;
      continue;
    }
    if (key === 'AND' && Array.isArray(cond)) {
      if (!(cond as Record<string, unknown>[]).every((c) => matchesWhere(row, c))) return false;
      continue;
    }
    if (key === 'class' && cond && typeof cond === 'object') {
      const expected = cond as { studioId?: string };
      if (expected.studioId && row.classStudioId !== expected.studioId) return false;
      continue;
    }
    if (!matchesDateFilter(row[key], cond)) return false;
  }
  return true;
}

function matchesMember(m: FakeStudioMember, where: Record<string, unknown>): boolean {
  if (where.AND && Array.isArray(where.AND)) {
    return (where.AND as Record<string, unknown>[]).every((c) => matchesMember(m, c));
  }
  if (where.studioId && m.studioId !== where.studioId) return false;
  if (where.status && m.status !== where.status) return false;
  if (where.userId === null && m.userId !== null) return false;
  if (typeof where.userId === 'string' && m.userId !== where.userId) return false;
  if (
    where.userId &&
    typeof where.userId === 'object' &&
    'not' in where.userId &&
    (where.userId as { not: unknown }).not === null &&
    m.userId === null
  ) {
    return false;
  }
  if (where.user && (!m.userId || !m.membershipActive || m.traineeGrantRevoked)) return false;
  const pc = where.primaryCoach as { coachId?: string } | undefined;
  if (pc?.coachId && m.primaryCoach?.coachId !== pc.coachId) return false;
  return true;
}

function projectRecord(
  row: FakeCoachRecord,
  select?: Record<string, unknown>,
): Record<string, unknown> {
  const member = fx.members.find((m) => m.id === row.memberId);
  const fullMember = member
    ? {
        id: member.id,
        studioId: member.studioId,
        userId: member.userId,
        primaryCoach: member.primaryCoach ? { ...member.primaryCoach } : null,
      }
    : null;
  if (!select) {
    return { ...row, member: fullMember };
  }
  const out: Record<string, unknown> = {};
  for (const [key, spec] of Object.entries(select)) {
    if (!spec) continue;
    if (key === 'member') {
      if (spec === true || !fullMember) {
        out.member = fullMember;
      } else if (typeof spec === 'object' && 'select' in (spec as Record<string, unknown>)) {
        const mSelect = (spec as { select: Record<string, unknown> }).select;
        const mOut: Record<string, unknown> = {};
        for (const [mKey, mVal] of Object.entries(mSelect)) {
          if (mVal) mOut[mKey] = fullMember[mKey as keyof typeof fullMember];
        }
        out.member = mOut;
      }
    } else {
      out[key] = row[key as keyof FakeCoachRecord];
    }
  }
  return out;
}

function matchesRecordWhere(row: FakeCoachRecord, where: Record<string, unknown>): boolean {
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'OR' && Array.isArray(cond)) {
      if (!(cond as Record<string, unknown>[]).some((c) => matchesRecordWhere(row, c)))
        return false;
      continue;
    }
    if (key === 'AND' && Array.isArray(cond)) {
      if (!(cond as Record<string, unknown>[]).every((c) => matchesRecordWhere(row, c)))
        return false;
      continue;
    }
    if (key === 'member' && cond && typeof cond === 'object') {
      const member = fx.members.find((m) => m.id === row.memberId);
      if (!member || !matchesMember(member, cond as Record<string, unknown>)) return false;
      continue;
    }
    if (!matchesDateFilter(row[key as keyof FakeCoachRecord], cond)) return false;
  }
  return true;
}

function makeFakeTx() {
  const recordDelegate = {
    findMany: async ({
      where,
      select,
      take,
    }: {
      where: Record<string, unknown>;
      select?: Record<string, unknown>;
      take?: number;
    }) =>
      fx.records
        .filter((row) => matchesRecordWhere(row, where))
        .slice(0, take ?? 500)
        .map((row) => projectRecord(row, select)),
    findFirst: async ({
      where,
      select,
    }: {
      where: Record<string, unknown>;
      select?: Record<string, unknown>;
    }) => {
      const found = fx.records.find((row) => matchesRecordWhere(row, where));
      return found ? projectRecord(found, select) : null;
    },
    findUnique: async ({
      where,
      select,
    }: {
      where: { id: string };
      select?: Record<string, unknown>;
    }) => {
      const found = fx.records.find((row) => row.id === where.id);
      return found ? projectRecord(found, select) : null;
    },
    count: async ({ where }: { where: Record<string, unknown> }) =>
      fx.records.filter((row) => matchesRecordWhere(row, where)).length,
    create: async ({
      data,
      select,
    }: {
      data: Omit<FakeCoachRecord, 'id' | 'createdAt' | 'completedAt'> & {
        id?: string;
        completedAt?: Date | null;
      };
      select?: Record<string, unknown>;
    }) => {
      const id = data.id ?? `rec-gen-${fx.seq++}`;
      if (fx.records.some((t) => t.id === id)) {
        const err = new Error('Unique constraint failed') as Error & { code: string };
        err.code = 'P2002';
        throw err;
      }
      const row: FakeCoachRecord = {
        ...data,
        id,
        completedAt: data.completedAt ?? null,
        createdAt: new Date(),
      };
      fx.records.push(row);
      return projectRecord(row, select);
    },
    update: async ({
      where,
      data,
      select,
    }: {
      where: { id: string };
      data: Partial<FakeCoachRecord>;
      select?: Record<string, unknown>;
    }) => {
      const row = fx.records.find((t) => t.id === where.id);
      if (!row) throw new Error('Not found');
      Object.assign(row, data);
      return projectRecord(row, select);
    },
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: Partial<FakeCoachRecord>;
    }) => {
      let count = 0;
      for (const row of fx.records) {
        if (matchesRecordWhere(row, where)) {
          Object.assign(row, data);
          count++;
        }
      }
      return { count };
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const before = fx.records.length;
      fx.records = fx.records.filter((row) => !matchesRecordWhere(row, where));
      return { count: before - fx.records.length };
    },
  };

  return {
    ...(fx.hasRecordModel ? { coachRecord: recordDelegate } : {}),
    studioMember: {
      findMany: async ({ where }: { where: Record<string, unknown> }) =>
        fx.members.filter((m) => matchesMember(m, where)),
      findFirst: async ({ where }: { where: Record<string, unknown> }) =>
        fx.members.find((m) => matchesMember(m, where)) ?? null,
    },
    nutritionProfile: {
      findMany: async () => [],
    },
    classSession: {
      findMany: async () => [],
    },
    checkIn: {
      findMany: async ({
        where,
        distinct,
      }: {
        where: Record<string, unknown>;
        distinct?: string[];
      }) => {
        const rows = fx.checkIns
          .filter((row) => matchesWhere(row as unknown as Record<string, unknown>, where))
          .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
        if (distinct?.includes('userId')) {
          const seen = new Set<string>();
          return rows.filter((r) => (seen.has(r.userId) ? false : (seen.add(r.userId), true)));
        }
        return rows;
      },
    },
    planAssignment: {
      findMany: async ({ where }: { where: { studioId: string; userId: { in: string[] } } }) =>
        fx.plans.filter((p) => p.studioId === where.studioId && where.userId.in.includes(p.userId)),
    },
    workoutSet: {
      findMany: async ({
        where,
        distinct,
      }: {
        where: Record<string, unknown>;
        distinct?: string[];
      }) => {
        const rows = fx.workoutSets
          .filter((row) => matchesWhere(row as unknown as Record<string, unknown>, where))
          .sort((a, b) => b.endedAt.getTime() - a.endedAt.getTime());
        if (distinct?.includes('userId')) {
          const seen = new Set<string>();
          return rows.filter((r) => (seen.has(r.userId) ? false : (seen.add(r.userId), true)));
        }
        return rows;
      },
    },
    studioSession: {
      findMany: async ({
        where,
        distinct,
      }: {
        where: Record<string, unknown>;
        distinct?: string[];
      }) => {
        const rows = fx.floorSessions
          .filter((row) => matchesWhere(row as unknown as Record<string, unknown>, where))
          .sort(
            (a, b) => b.date.localeCompare(a.date) || b.startedAt.getTime() - a.startedAt.getTime(),
          );
        if (distinct?.includes('memberId')) {
          const seen = new Set<string>();
          return rows.filter((r) => (seen.has(r.memberId) ? false : (seen.add(r.memberId), true)));
        }
        return rows;
      },
    },
    mobilityAssessment: {
      findMany: async ({
        where,
        distinct,
      }: {
        where: Record<string, unknown>;
        distinct?: string[];
      }) => {
        const rows = fx.mobility
          .filter((row) => matchesWhere(row as unknown as Record<string, unknown>, where))
          .sort(
            (a, b) =>
              b.assessedOn.localeCompare(a.assessedOn) ||
              b.createdAt.getTime() - a.createdAt.getTime(),
          );
        if (distinct?.includes('memberId')) {
          const seen = new Set<string>();
          return rows.filter((r) => (seen.has(r.memberId) ? false : (seen.add(r.memberId), true)));
        }
        return rows;
      },
    },
    auditEvent: {
      create: async ({ data }: { data: FakeAudit }) => {
        fx.audits.push(data);
        return data;
      },
    },
  };
}

vi.mock('@/lib/db', () => ({
  db: {
    rateLimit: { upsert: async () => ({ count: 1 }) },
    $transaction: async <T>(fn: (tx: ReturnType<typeof makeFakeTx>) => Promise<T>) =>
      fn(makeFakeTx()),
  },
  isSqliteDatabase: () => true,
  databaseProvider: () => 'sqlite',
}));

vi.mock('@/lib/studio-access', async (original) => {
  const actual = await original<typeof import('@/lib/studio-access')>();
  const resolveAccess = (userId: string, studioId?: string) => {
    const target = studioId ?? 'studio-1';
    const role = fx.coachRoles.get(`${target}:${userId}`);
    if (!fx.activeStudioIds.has(target) || !role) return null;
    return {
      studio: { id: target, name: `Studio ${target}`, ownerId: 'admin-1', status: 'active' },
      admin: role === 'admin',
      coach: role === 'admin' || role === 'coach',
      trainee: role === 'trainee',
      role,
    };
  };
  return {
    ...actual,
    studioAccess: async (userId: string, studioId?: string) => resolveAccess(userId, studioId),
    requireStudio: async (userId: string, permission: 'admin' | 'coach', studioId?: string) => {
      const access = resolveAccess(userId, studioId);
      if (!access?.[permission]) {
        const { ApiError } =
          await vi.importActual<typeof import('@/lib/security')>('@/lib/security');
        throw new ApiError(403, 'An active studio coaching role is required.');
      }
      return access;
    },
  };
});

vi.mock('@/lib/security', async (original) => {
  const actual = await original<typeof import('@/lib/security')>();
  return {
    ...actual,
    requireUser: async () => {
      if (!fx.actor) throw new actual.ApiError(401, 'Please sign in to continue.');
      return fx.actor;
    },
  };
});

const fullScores: MobilityScores = {
  deepSquat: 3,
  toeTouch: 2,
  shoulderReach: 2,
  hipSwitch: 2,
  ankleWall: 2,
  thoracic: 2,
};

function makeRequest(body: unknown, headers: Record<string, string> = {}) {
  return new Request('http://localhost:3000/api/coach-tasks', {
    method: 'POST',
    headers: {
      origin: 'http://localhost:3000',
      'content-type': 'application/json',
      ...headers,
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('coach-tasks pure helpers', () => {
  const now = new Date('2026-12-30T11:00:00Z'); // 16:30 IST

  it('validates real calendar dates and history window bounds', () => {
    expect(isValidIsoDate('2026-12-30')).toBe(true);
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('30-12-2026')).toBe(false);
    expect(taskHistoryDate(null, now)).toBe('2026-12-30');
    expect(taskHistoryDate('2026-10-01', now)).toBe('2026-10-01');
    expect(taskHistoryDate('2026-09-30', now)).toBeNull();
    expect(taskHistoryDate('2026-12-31', now)).toBeNull();
    expect(validateTaskDueOn('2026-12-20', '2026-12-25', '2026-12-30')).toMatch(/assignment date/i);
    expect(validateTaskDueOn('2026-12-25', '2026-12-25', '2026-12-30')).toBeNull();
    expect(validateTaskDueOn('2028-01-01', '2026-12-25', '2026-12-30')).toMatch(/next year/i);
  });

  it('validates strict command schemas', () => {
    expect(
      coachTaskCommandSchema.safeParse({
        action: 'create',
        userId: 'u1',
        title: 'Call trainee',
        dueOn: '2026-12-30',
        priority: 'high',
      }).success,
    ).toBe(true);
    expect(
      coachTaskCommandSchema.safeParse({
        action: 'create',
        userId: 'u1',
        title: 'Call trainee',
        dueOn: '2026-12-30',
        extraField: true,
      }).success,
    ).toBe(false);
    expect(
      coachTaskCommandSchema.safeParse({ action: 'update', id: 'task-12345678' }).success,
    ).toBe(false);
    expect(coachTaskCommandSchema.safeParse({ action: 'complete', id: 'bad' }).success).toBe(false);
  });

  it('enforces studio, coach, trainee and assignment date window', () => {
    const scope = {
      studioId: 'studio-1',
      coachId: 'coach-1',
      userId: 'user-1',
      assignedAt: '2026-12-25T10:00:00Z',
    };
    expect(
      isTaskInAssignmentWindow(
        {
          studioId: 'studio-1',
          coachId: 'coach-1',
          userId: 'user-1',
          dueOn: '2026-12-25',
          createdAt: '2026-12-25T10:00:00Z',
        },
        scope,
      ),
    ).toBe(true);
    expect(
      isTaskInAssignmentWindow(
        {
          studioId: 'studio-1',
          coachId: 'coach-1',
          userId: 'user-1',
          dueOn: '2026-12-25',
          createdAt: '2026-12-25T09:59:59Z',
        },
        scope,
      ),
    ).toBe(false);
    expect(
      isTaskInAssignmentWindow(
        {
          studioId: 'studio-1',
          coachId: 'coach-1',
          userId: 'user-1',
          dueOn: '2026-12-24',
          createdAt: '2026-12-26T10:00:00Z',
        },
        scope,
      ),
    ).toBe(false);
    expect(
      isTaskInAssignmentWindow(
        {
          studioId: 'studio-2',
          coachId: 'coach-1',
          userId: 'user-1',
          dueOn: '2026-12-26',
          createdAt: '2026-12-26T10:00:00Z',
        },
        scope,
      ),
    ).toBe(false);
    expect(
      isTaskInAssignmentWindow(
        {
          studioId: 'studio-1',
          coachId: 'coach-2',
          userId: 'user-1',
          dueOn: '2026-12-26',
          createdAt: '2026-12-26T10:00:00Z',
        },
        scope,
      ),
    ).toBe(false);
  });

  it('sorts open tasks by due date then priority and groups daily history in IST', () => {
    const t = (patch: Partial<CoachTaskView>): CoachTaskView => ({
      id: 'task-1',
      userId: 'u1',
      userName: 'Anu',
      title: 'Task',
      dueOn: '2026-12-30',
      priority: 'normal',
      completedAt: null,
      createdAt: '2026-12-30T01:00:00Z',
      ...patch,
    });
    const sorted = [
      t({ id: 'later', dueOn: '2026-12-31', priority: 'high' }),
      t({ id: 'today-low', dueOn: '2026-12-30', priority: 'low' }),
      t({ id: 'today-high', dueOn: '2026-12-30', priority: 'high' }),
      t({ id: 'overdue', dueOn: '2026-12-28', priority: 'low' }),
    ].sort(compareOpenTasks);
    expect(sorted.map((item) => item.id)).toEqual(['overdue', 'today-high', 'today-low', 'later']);

    const history = buildDailyHistory(
      [t({ id: 'open-29', dueOn: '2026-12-29' })],
      [
        // 18:29 UTC on Dec 29 is 23:59 IST on Dec 29.
        t({ id: 'done-29', completedAt: '2026-12-29T18:29:00Z' }),
        // 18:30 UTC on Dec 29 is 00:00 IST on Dec 30.
        t({ id: 'done-30', completedAt: '2026-12-29T18:30:00Z' }),
      ],
      '2026-12-30',
      7,
    );
    expect(history.map((d) => d.date)).toEqual(['2026-12-30', '2026-12-29']);
    expect(history[0].completed.map((x) => x.id)).toEqual(['done-30']);
    expect(history[1].completed.map((x) => x.id)).toEqual(['done-29']);
    expect(history[1].dueOpen.map((x) => x.id)).toEqual(['open-29']);
  });

  it('builds suggestions strictly from records since assignment and avoids false quiet alerts', () => {
    const recentClient: SuggestionSourceClient = {
      userId: 'u-new',
      name: 'New Trainee',
      assignedAt: '2026-12-28T06:00:00Z',
      assignedOn: '2026-12-28',
      hasPlan: false,
      latestCheckIn: {
        id: 'ci-old',
        userId: 'u-new',
        userName: 'New Trainee',
        energy: 1,
        soreness: 5,
        effort: null,
        sleepHours: null,
        bodyweightKg: null,
        note: '',
        journal: { ...emptyJournal },
        // Before assignment: must be ignored.
        createdAt: '2026-12-27T12:00:00Z',
      },
      lastWorkoutSetAt: null,
      lastFloorSessionAt: null,
      latestMobility: {
        id: 'mob-old',
        assessedOn: '2026-12-20',
        scores: { ...fullScores, deepSquat: 0 },
      },
    };
    const veteranClient: SuggestionSourceClient = {
      userId: 'u-vet',
      name: 'Veteran Trainee',
      assignedAt: '2026-12-01T06:00:00Z',
      assignedOn: '2026-12-01',
      hasPlan: true,
      latestCheckIn: {
        id: 'ci-live',
        userId: 'u-vet',
        userName: 'Veteran Trainee',
        energy: 2,
        soreness: 4,
        effort: null,
        sleepHours: null,
        bodyweightKg: null,
        note: '',
        journal: { ...emptyJournal, stress: true },
        createdAt: '2026-12-30T05:00:00Z',
      },
      lastWorkoutSetAt: null,
      lastFloorSessionAt: null,
      latestMobility: {
        id: 'mob-pain',
        assessedOn: '2026-12-29',
        scores: { ...fullScores, shoulderReach: 0 },
      },
    };

    const existingOpen: CoachTaskView = {
      id: 'existing-1',
      userId: 'u-new',
      userName: 'New Trainee',
      title: 'Assign a workout plan to New Trainee',
      dueOn: '2026-12-30',
      priority: 'normal',
      completedAt: null,
      createdAt: '2026-12-30T02:00:00Z',
    };

    const suggestions = buildTaskSuggestions([recentClient, veteranClient], [existingOpen], now);
    const newItems = suggestions.filter((s) => s.userId === 'u-new');
    // Only the plan suggestion fires for New Trainee (already marked added); no pre-assignment alerts,
    // no 7-day quiet alert, and no 14-day mobility suggestion!
    expect(newItems).toHaveLength(1);
    expect(newItems[0]).toMatchObject({ source: 'plan', alreadyAdded: true });

    const vetItems = suggestions.filter((s) => s.userId === 'u-vet');
    expect(vetItems.map((s) => s.source)).toEqual(['check-in', 'mobility', 'activity']);
    expect(vetItems[0]).toMatchObject({ priority: 'high', alreadyAdded: false });
    expect(vetItems[1]).toMatchObject({ priority: 'high', source: 'mobility' });
    expect(vetItems[1].evidence).toContain('Shoulder reach');
    expect(vetItems[2].evidence).toContain('does not mean a missed session');
  });
});

describe('/api/coach-tasks route authorization and lifecycle', () => {
  beforeEach(async () => {
    fx.actor = { id: 'coach-1' };
    fx.hasRecordModel = true;
    fx.members = [
      {
        id: 'mem-1',
        studioId: 'studio-1',
        userId: 'trainee-1',
        name: 'Anu Rao',
        status: 'active',
        membershipActive: true,
        primaryCoach: { coachId: 'coach-1', assignedAt: new Date('2026-12-20T00:00:00Z') },
      },
      {
        id: 'mem-other',
        studioId: 'studio-1',
        userId: 'trainee-2',
        name: 'Bala Dev',
        status: 'active',
        membershipActive: true,
        primaryCoach: { coachId: 'coach-2', assignedAt: new Date('2026-12-20T00:00:00Z') },
      },
      {
        id: 'mem-paused',
        studioId: 'studio-1',
        userId: 'trainee-3',
        name: 'Paused Member',
        status: 'paused',
        membershipActive: true,
        primaryCoach: { coachId: 'coach-1', assignedAt: new Date('2026-12-20T00:00:00Z') },
      },
      {
        id: 'mem-revoked',
        studioId: 'studio-1',
        userId: 'trainee-4',
        name: 'Revoked Member',
        status: 'active',
        membershipActive: true,
        traineeGrantRevoked: true,
        primaryCoach: { coachId: 'coach-1', assignedAt: new Date('2026-12-20T00:00:00Z') },
      },
    ];
    fx.records = [];
    fx.checkIns = [];
    fx.plans = [];
    fx.workoutSets = [];
    fx.floorSessions = [];
    fx.mobility = [];
    fx.audits = [];
    fx.seq = 1;
    (await import('@/lib/security')).resetRateWindows();
  });

  const get = async (query = '') =>
    (await import('../src/app/api/coach-tasks/route')).GET(
      new Request(`http://localhost:3000/api/coach-tasks${query}`),
    );
  const post = async (body: unknown, headers: Record<string, string> = {}) =>
    (await import('../src/app/api/coach-tasks/route')).POST(makeRequest(body, headers));

  it('rejects unauthenticated, trainee, cross-studio and unmigrated requests', async () => {
    fx.actor = null;
    expect((await get()).status).toBe(401);
    expect((await post({ action: 'complete', id: 'task-12345678' })).status).toBe(401);

    fx.actor = { id: 'trainee-1' };
    expect((await get()).status).toBe(403);

    fx.actor = { id: 'coach-1' };
    expect((await get('?studioId=studio-2')).status).toBe(403);
    expect((await get('?date=2026-02-30')).status).toBe(400);
    expect(
      (await post({ action: 'complete', id: 'task-12345678' }, { origin: 'https://evil.example' }))
        .status,
    ).toBe(403);

    fx.hasRecordModel = false;
    expect((await get()).status).toBe(503);
  });

  it('strictly scopes reads and writes to active primary assignments and coach (including admins)', async () => {
    const res = await get('?studioId=studio-1');
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('private, no-store');
    const body = await res.json();
    expect(body.clients.map((c: { id: string }) => c.id)).toEqual(['trainee-1']);

    // Cannot create task for another coach's trainee, paused member or revoked trainee.
    for (const userId of ['trainee-2', 'trainee-3', 'trainee-4']) {
      const denied = await post({
        action: 'create',
        studioId: 'studio-1',
        userId,
        title: 'Check in',
        dueOn: body.today,
        priority: 'normal',
      });
      expect(denied.status).toBe(404);
    }

    // Cannot backdate before assignment date.
    const backdated = await post({
      action: 'create',
      studioId: 'studio-1',
      userId: 'trainee-1',
      title: 'Backdated',
      dueOn: '2026-12-19',
      priority: 'normal',
    });
    expect(backdated.status).toBe(400);

    // Create task for assigned trainee with idempotent client id.
    const createdRes = await post({
      action: 'create',
      studioId: 'studio-1',
      id: 'client-task-0001',
      userId: 'trainee-1',
      title: 'Review knee tracking',
      dueOn: body.today,
      priority: 'high',
    });
    expect(createdRes.status).toBe(200);
    const created = await createdRes.json();
    expect(created.task).toMatchObject({
      id: 'client-task-0001',
      userId: 'trainee-1',
      title: 'Review knee tracking',
      priority: 'high',
      completedAt: null,
    });
    expect(fx.audits).toHaveLength(1);
    expect(fx.audits[0].action).toBe('coachTask.create');
    expect(JSON.stringify(fx.audits[0])).not.toContain('Review knee tracking');

    // Duplicate retry returns same task without creating a second row.
    const retry = await post({
      action: 'create',
      studioId: 'studio-1',
      id: 'client-task-0001',
      userId: 'trainee-1',
      title: 'Review knee tracking',
      dueOn: body.today,
      priority: 'high',
    });
    expect((await retry.json()).duplicate).toBe(true);
    expect(fx.records).toHaveLength(1);
    expect(fx.records[0]).toMatchObject({
      id: 'client-task-0001',
      memberId: 'mem-1',
      coachId: 'coach-1',
      kind: 'task',
      notes: '',
    });

    // Studio admin who is NOT primary coach cannot view or modify coach-1's task.
    fx.actor = { id: 'admin-1' };
    const adminRead = await (await get('?studioId=studio-1')).json();
    expect(adminRead.clients).toEqual([]);
    expect(adminRead.openTasks).toEqual([]);
    expect(
      (await post({ action: 'complete', studioId: 'studio-1', id: 'client-task-0001' })).status,
    ).toBe(404);
  });

  it('supports update, idempotent complete/reopen and isolates tasks across reassignment', async () => {
    const initial = await (await get('?studioId=studio-1')).json();
    const today = initial.today as string;
    await post({
      action: 'create',
      studioId: 'studio-1',
      id: 'client-task-0002',
      userId: 'trainee-1',
      title: 'Initial follow-up',
      dueOn: today,
      priority: 'low',
    });

    const updated = await (
      await post({
        action: 'update',
        studioId: 'studio-1',
        id: 'client-task-0002',
        title: 'Updated follow-up',
        priority: 'high',
      })
    ).json();
    expect(updated.task).toMatchObject({ title: 'Updated follow-up', priority: 'high' });

    const done1 = await (
      await post({ action: 'complete', studioId: 'studio-1', id: 'client-task-0002' })
    ).json();
    const done2 = await (
      await post({ action: 'complete', studioId: 'studio-1', id: 'client-task-0002' })
    ).json();
    expect(done1.task.completedAt).toBeTruthy();
    expect(done2.task.completedAt).toBe(done1.task.completedAt);

    const reopened = await (
      await post({ action: 'reopen', studioId: 'studio-1', id: 'client-task-0002' })
    ).json();
    expect(reopened.task.completedAt).toBeNull();

    // Reassign trainee-1 to coach-2: coach-1 loses access, coach-2 never sees coach-1's task.
    fx.members[0].primaryCoach = {
      coachId: 'coach-2',
      assignedAt: new Date(Date.now() + 1000),
    };
    const coach1After = await (await get('?studioId=studio-1')).json();
    expect(coach1After.clients).toEqual([]);
    expect(coach1After.openTasks).toEqual([]);
    expect(
      (await post({ action: 'complete', studioId: 'studio-1', id: 'client-task-0002' })).status,
    ).toBe(404);

    fx.actor = { id: 'coach-2' };
    const coach2After = await (await get('?studioId=studio-1')).json();
    expect(coach2After.clients.map((c: { id: string }) => c.id)).toContain('trainee-1');
    expect(coach2After.openTasks).toEqual([]);

    // Reassign back to coach-1 with a newer assignedAt: pre-reassignment task stays hidden & locked.
    fx.members[0].primaryCoach = {
      coachId: 'coach-1',
      assignedAt: new Date(Date.now() + 60_000),
    };
    fx.actor = { id: 'coach-1' };
    const coach1Back = await (await get('?studioId=studio-1')).json();
    expect(coach1Back.openTasks).toEqual([]);
    expect(
      (await post({ action: 'complete', studioId: 'studio-1', id: 'client-task-0002' })).status,
    ).toBe(404);
  });

  it('builds real-record suggestions and marks today-completed tasks added even on past history dates', async () => {
    const yesterday = new Date(Date.now() - 86_400_000);
    const yesterdayDay = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(yesterday);
    const oldPreAssignmentCheckIn = new Date('2026-12-19T12:00:00Z');
    fx.checkIns = [
      {
        id: 'ci-pre',
        userId: 'trainee-1',
        energy: 1,
        soreness: 5,
        effort: null,
        sleepHours: null,
        bodyweightKg: null,
        note: '',
        journal: { ...emptyJournal },
        createdAt: oldPreAssignmentCheckIn,
      },
    ];
    const res1 = await (await get('?studioId=studio-1')).json();
    // Pre-assignment check-in is excluded; plan and 10-day quiet-activity suggestions fire
    // (explicitly noting no log does not mean a missed session).
    expect(res1.suggestions.map((s: { source: string }) => s.source)).toEqual(['plan', 'activity']);
    expect(res1.suggestions[1].evidence).toContain('does not mean a missed session');

    // Add and complete the plan suggestion today, then browse yesterday's history date.
    const planTitle = res1.suggestions[0].title as string;
    await post({
      action: 'create',
      studioId: 'studio-1',
      id: 'client-task-plan1',
      userId: 'trainee-1',
      title: planTitle,
      dueOn: res1.today,
      priority: 'normal',
    });
    await post({ action: 'complete', studioId: 'studio-1', id: 'client-task-plan1' });

    const pastView = await (await get(`?studioId=studio-1&date=${yesterdayDay}`)).json();
    expect(pastView.suggestions.find((s: { source: string }) => s.source === 'plan')).toMatchObject(
      { source: 'plan', alreadyAdded: true },
    );
  });

  it('unifies CoachRecord tasks across /api/coach-day and /api/coach-tasks without exposing notes or note rows', async () => {
    const dayGet = async (query = '') =>
      (await import('../src/app/api/coach-day/route')).GET(
        new Request(`http://localhost:3000/api/coach-day${query}`),
      );
    const dayPost = async (body: unknown) =>
      (await import('../src/app/api/coach-day/route')).POST(
        new Request('http://localhost:3000/api/coach-day', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:3000',
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
      );

    const initial = await (await get('?studioId=studio-1')).json();
    const today = initial.today as string;

    // Seed an invalid/null dueOn task and a private note for the same member.
    const noteRes = await dayPost({
      action: 'note',
      userId: 'trainee-1',
      title: 'Private session note',
      notes: 'Confidential coaching note',
    });
    expect(noteRes.status).toBe(200);
    const noteId = (await noteRes.json()).id as string;

    // Pad with a note ID that satisfies taskIdSchema so we can prove /api/coach-tasks blocks it.
    fx.records.push(
      {
        id: 'private-note-01',
        memberId: 'mem-1',
        coachId: 'coach-1',
        kind: 'note',
        title: 'Do not leak as task',
        notes: 'Keep private',
        priority: 'normal',
        dueOn: today,
        completedAt: null,
        createdAt: new Date(),
      },
      {
        id: 'null-due-task-01',
        memberId: 'mem-1',
        coachId: 'coach-1',
        kind: 'task',
        title: 'Missing due date',
        notes: '',
        priority: 'normal',
        dueOn: null,
        completedAt: null,
        createdAt: new Date(),
      },
      {
        id: 'foreign-rec-0001',
        memberId: 'mem-other',
        coachId: 'coach-2',
        kind: 'task',
        title: 'Coach 2 task',
        notes: 'Secret',
        priority: 'high',
        dueOn: today,
        completedAt: null,
        createdAt: new Date(),
      },
    );

    // Backdated task via /api/coach-day is rejected before assignment date.
    expect(
      (
        await dayPost({
          action: 'task',
          userId: 'trainee-1',
          title: 'Too early',
          notes: '',
          dueOn: '2026-12-19',
          priority: 'normal',
        })
      ).status,
    ).toBe(400);

    // Create a follow-up with private notes in /api/coach-day.
    const dayTaskRes = await dayPost({
      action: 'task',
      userId: 'trainee-1',
      title: 'Check ankle mobility',
      notes: 'Keep heel grounded',
      dueOn: today,
      priority: 'high',
    });
    expect(dayTaskRes.status).toBe(200);
    const dayTaskId = (await dayTaskRes.json()).id as string;

    // /api/coach-tasks sees only the valid task and omits notes from the DTO.
    const list = await (await get('?studioId=studio-1')).json();
    expect(list.openTasks.map((t: { id: string }) => t.id)).toEqual([dayTaskId]);
    expect(Object.keys(list.openTasks[0]).sort()).toEqual([
      'completedAt',
      'createdAt',
      'dueOn',
      'id',
      'priority',
      'title',
      'userId',
      'userName',
    ]);
    expect(JSON.stringify(list)).not.toContain('Keep heel grounded');
    expect(JSON.stringify(list)).not.toContain('Confidential coaching note');
    expect(JSON.stringify(list)).not.toContain('private-note-01');

    // /api/coach-tasks cannot mutate or collide with note rows or another coach's record.
    for (const blockedId of [noteId, 'private-note-01', 'null-due-task-01', 'foreign-rec-0001']) {
      if (blockedId.length < 8) continue;
      expect((await post({ action: 'complete', studioId: 'studio-1', id: blockedId })).status).toBe(
        404,
      );
      expect(
        (
          await post({
            action: 'create',
            studioId: 'studio-1',
            id: blockedId,
            userId: 'trainee-1',
            title: 'Collision attempt',
            dueOn: today,
            priority: 'normal',
          })
        ).status,
      ).toBe(404);
    }

    // Editing and completing through /api/coach-tasks preserves private notes on CoachRecord.
    const edited = await post({
      action: 'update',
      studioId: 'studio-1',
      id: dayTaskId,
      title: 'Check ankle dorsiflexion',
    });
    expect(edited.status).toBe(200);
    expect((await post({ action: 'complete', studioId: 'studio-1', id: dayTaskId })).status).toBe(
      200,
    );
    const afterUpdate = await (await dayGet()).json();
    const updatedRow = afterUpdate.records.find((r: { id: string }) => r.id === dayTaskId);
    expect(updatedRow).toMatchObject({
      title: 'Check ankle dorsiflexion',
      notes: 'Keep heel grounded',
    });
    expect(updatedRow.completedAt).toBeTruthy();

    // Reassign trainee-1 to coach-2, then back to coach-1 with a newer assignedAt.
    fx.members[0].primaryCoach = {
      coachId: 'coach-2',
      assignedAt: new Date(Date.now() + 1_000),
    };
    const coach1Away = await (await dayGet()).json();
    expect(coach1Away.records).toEqual([]);
    expect((await dayPost({ action: 'complete', id: dayTaskId, done: false })).status).toBe(404);
    expect((await dayPost({ action: 'delete', id: dayTaskId })).status).toBe(404);

    fx.members[0].primaryCoach = {
      coachId: 'coach-1',
      assignedAt: new Date(Date.now() + 60_000),
    };
    const coach1Back = await (await dayGet()).json();
    expect(coach1Back.records.filter((r: { kind: string }) => r.kind === 'task')).toEqual([]);
    expect(coach1Back.records.some((r: { id: string }) => r.id === noteId)).toBe(true);
    expect((await dayPost({ action: 'complete', id: dayTaskId, done: false })).status).toBe(404);
    expect((await dayPost({ action: 'delete', id: dayTaskId })).status).toBe(404);

    const coach1TasksBack = await (await get('?studioId=studio-1')).json();
    expect(coach1TasksBack.openTasks).toEqual([]);
    expect(coach1TasksBack.completedTasks).toEqual([]);
  });

  it('hides prior-assignment tasks when an admin-coach is reassigned back to the same trainee', async () => {
    const dayGet = async () =>
      (await import('../src/app/api/coach-day/route')).GET(
        new Request('http://localhost:3000/api/coach-day'),
      );
    const dayPost = async (body: unknown) =>
      (await import('../src/app/api/coach-day/route')).POST(
        new Request('http://localhost:3000/api/coach-day', {
          method: 'POST',
          headers: {
            origin: 'http://localhost:3000',
            'content-type': 'application/json',
          },
          body: JSON.stringify(body),
        }),
      );

    const today = (await (await get('?studioId=studio-1')).json()).today as string;
    fx.actor = { id: 'admin-1' };
    fx.members[0].primaryCoach = {
      coachId: 'admin-1',
      assignedAt: new Date('2026-12-20T00:00:00Z'),
    };

    const createdRes = await dayPost({
      action: 'task',
      userId: 'trainee-1',
      title: 'Admin primary follow-up',
      notes: 'Before reassignment',
      dueOn: today,
      priority: 'high',
    });
    expect(createdRes.status).toBe(200);
    const taskId = (await createdRes.json()).id as string;

    // Task for coach-2's trainee remains visible in admin's coach-day, but never in coach-tasks.
    const delegatedRes = await dayPost({
      action: 'task',
      userId: 'trainee-2',
      title: 'Studio oversight check',
      notes: 'Admin note',
      dueOn: today,
      priority: 'normal',
    });
    expect(delegatedRes.status).toBe(200);
    const delegatedId = (await delegatedRes.json()).id as string;

    const beforeReassign = await (await dayGet()).json();
    expect(beforeReassign.records.map((r: { id: string }) => r.id)).toEqual(
      expect.arrayContaining([taskId, delegatedId]),
    );
    const adminTasksBefore = await (await get('?studioId=studio-1')).json();
    expect(adminTasksBefore.openTasks.map((t: { id: string }) => t.id)).toEqual([taskId]);

    // Reassign trainee-1 to coach-2, then back to admin-1 with a newer assignedAt.
    fx.members[0].primaryCoach = {
      coachId: 'coach-2',
      assignedAt: new Date(Date.now() + 1_000),
    };
    fx.members[0].primaryCoach = {
      coachId: 'admin-1',
      assignedAt: new Date(Date.now() + 60_000),
    };

    const afterReassign = await (await dayGet()).json();
    expect(afterReassign.records.map((r: { id: string }) => r.id)).toEqual([delegatedId]);
    expect((await dayPost({ action: 'complete', id: taskId, done: true })).status).toBe(404);
    expect((await dayPost({ action: 'delete', id: taskId })).status).toBe(404);

    const adminTasksAfter = await (await get('?studioId=studio-1')).json();
    expect(adminTasksAfter.openTasks).toEqual([]);
  });
});
