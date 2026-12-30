import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  REVIEW_DRAFT_CONSENT_VERSION,
  assertDeidentifiedPayload,
  buildClientReview,
  buildCoachReview,
  buildDeidentifiedDraftPayload,
  buildDeterministicDraft,
  buildWorkspaceReview,
  coachReviewDraftRequestSchema,
  normalizeAiDraftResponse,
  type ReviewClientInput,
} from '@/lib/coach-review';
import type { CheckInView, WorkspaceData, WorkoutSetView } from '@/lib/types';
import { ZodError } from 'zod';
import { TestApiError, testSafeError } from './route-mocks';

vi.mock('server-only', () => ({}));

// 2026-12-30 12:00 IST (06:30 UTC)
const NOW = new Date('2026-12-30T06:30:00.000Z');

function makeSet(patch: Partial<WorkoutSetView> & { endedAt: string }): WorkoutSetView {
  return {
    id: `set-${patch.endedAt}-${Math.random().toString(36).slice(2, 6)}`,
    clientId: 'client-set-1',
    classId: null,
    userId: 'u1',
    userName: 'Asha Rao',
    classTitle: 'Morning Strength 1:1',
    revision: 1,
    exercise: 'squat',
    ruleVersion: 'profile-v12',
    setNumber: 1,
    target: 10,
    reps: 10,
    holdMs: 0,
    activeMs: 60_000,
    trackedMs: 55_000,
    formScore: 88,
    qualityScore: 86,
    rangeDegrees: 105,
    repSeconds: 2.5,
    confidence: 0.9,
    rejectedReps: 0,
    loadKg: null,
    loadBasis: null,
    completed: true,
    measurementSource: 'automatic',
    targetUnit: 'reps',
    startedAt: patch.endedAt,
    ...patch,
  };
}

function makeCheckIn(patch: Partial<CheckInView> & { createdAt: string }): CheckInView {
  return {
    id: `ci-${patch.createdAt}`,
    userId: 'u1',
    userName: 'Asha Rao',
    energy: 3,
    soreness: 2,
    effort: null,
    sleepHours: 7.5,
    bodyweightKg: 62,
    note: 'Private personal note +91 9876543210 asha@example.test',
    journal: null,
    ...patch,
  };
}

function makeClient(patch: Partial<ReviewClientInput> = {}): ReviewClientInput {
  return {
    userId: 'u1',
    name: 'Asha Rao',
    assignedAt: '2026-12-01T00:00:00.000Z',
    joinedAt: '2026-11-01T00:00:00.000Z',
    hasAssignedPlan: true,
    assignedPlanName: 'Strength Foundations',
    sets: [],
    checkIns: [],
    loggedSessions: [],
    ...patch,
  };
}

describe('buildClientReview — authorization window and retention signals', () => {
  it('excludes sets and check-ins dated before coach assignment', () => {
    const review = buildClientReview(
      makeClient({
        assignedAt: '2026-12-25T00:00:00.000Z',
        sets: [
          makeSet({ endedAt: '2026-12-20T05:00:00.000Z', startedAt: '2026-12-20T04:55:00.000Z' }),
          makeSet({ endedAt: '2026-12-28T05:00:00.000Z', startedAt: '2026-12-28T04:55:00.000Z' }),
        ],
        checkIns: [makeCheckIn({ createdAt: '2026-12-21T05:00:00.000Z', energy: 1, soreness: 5 })],
      }),
      { windowDays: 7, now: NOW },
    );

    expect(review.activity.currentSets).toBe(1);
    expect(review.activity.priorSets).toBe(0);
    expect(review.recovery.checkInCount).toBe(0);
    expect(review.retentionSignals.some((s) => s.code === 'recovery-strain')).toBe(false);
    // Visible only 5 days (< 7), so inactive-log must not fire.
    expect(review.retentionSignals.some((s) => s.code === 'inactive-log')).toBe(false);
  });

  it('flags inactive log after 7+ visible days without blaming the trainee', () => {
    const review = buildClientReview(
      makeClient({
        assignedAt: '2026-12-10T00:00:00.000Z',
        sets: [makeSet({ endedAt: '2026-12-18T05:00:00.000Z' })],
      }),
      { windowDays: 7, now: NOW },
    );

    const inactive = review.retentionSignals.find((s) => s.code === 'inactive-log');
    expect(inactive).toBeDefined();
    expect(inactive?.evidence).toContain('Absence of a log does not mean a missed session');
    expect(review.priority).toBe('needs-attention');
    expect(
      review.suggestedActions.every((a) => a.autoAssign === false && a.requiresCoachReview),
    ).toBe(true);
  });

  it('flags sharp activity drop when prior window had comparable visible history', () => {
    const review = buildClientReview(
      makeClient({
        assignedAt: '2026-12-01T00:00:00.000Z',
        sets: [
          // Prior 7d: 2026-12-17 .. 2026-12-23 (4 sets)
          makeSet({ endedAt: '2026-12-18T05:00:00.000Z' }),
          makeSet({ endedAt: '2026-12-19T05:00:00.000Z' }),
          makeSet({ endedAt: '2026-12-21T05:00:00.000Z' }),
          makeSet({ endedAt: '2026-12-22T05:00:00.000Z' }),
          // Current 7d: 2026-12-24 .. 2026-12-30 (1 set)
          makeSet({ endedAt: '2026-12-28T05:00:00.000Z' }),
        ],
      }),
      { windowDays: 7, now: NOW },
    );

    expect(review.retentionSignals.some((s) => s.code === 'activity-drop')).toBe(true);
    expect(review.priority).toBe('watch');
  });

  it('flags recovery strain from recent low energy or high soreness check-in', () => {
    const review = buildClientReview(
      makeClient({
        sets: [
          makeSet({ endedAt: '2026-12-26T05:00:00.000Z' }),
          makeSet({ endedAt: '2026-12-27T05:00:00.000Z' }),
          makeSet({ endedAt: '2026-12-29T05:00:00.000Z' }),
        ],
        checkIns: [makeCheckIn({ createdAt: '2026-12-30T03:00:00.000Z', energy: 2, soreness: 4 })],
      }),
      { windowDays: 7, now: NOW },
    );

    expect(review.retentionSignals.some((s) => s.code === 'recovery-strain')).toBe(true);
    expect(review.priority).toBe('needs-attention');
  });

  it('never marks a newly assigned trainee (<7d) with no logs as needing attention', () => {
    const review = buildClientReview(
      makeClient({
        assignedAt: '2026-12-28T00:00:00.000Z',
        hasAssignedPlan: true,
      }),
      { windowDays: 7, now: NOW },
    );

    expect(review.priority).toBe('new');
    expect(review.retentionSignals.some((s) => s.code === 'inactive-log')).toBe(false);
  });
});

describe('buildClientReview — progression rules & provenance', () => {
  it('separates rule versions and target units instead of blending counts', () => {
    const review = buildClientReview(
      makeClient({
        sets: [
          makeSet({
            exercise: 'squat',
            ruleVersion: 'profile-v8',
            reps: 8,
            endedAt: '2026-12-20T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'squat',
            ruleVersion: 'profile-v8',
            reps: 8,
            endedAt: '2026-12-21T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'squat',
            ruleVersion: 'profile-v12',
            reps: 12,
            endedAt: '2026-12-27T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'squat',
            ruleVersion: 'profile-v12',
            reps: 12,
            endedAt: '2026-12-28T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'plank',
            targetUnit: 'seconds',
            measurementSource: 'timer',
            reps: 0,
            holdMs: 45_000,
            endedAt: '2026-12-28T06:00:00.000Z',
          }),
        ],
      }),
      { windowDays: 7, now: NOW },
    );

    expect(review.progression).toHaveLength(3);
    expect(review.progression.every((p) => p.trend === 'insufficient-data')).toBe(true);
  });

  it('detects load-up only with explicit loadBasis and respects append-only corrections', () => {
    const review = buildClientReview(
      makeClient({
        sets: [
          makeSet({
            exercise: 'curl',
            loadKg: 8,
            loadBasis: 'per-hand',
            armMode: 'both',
            reps: 10,
            endedAt: '2026-12-19T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'curl',
            loadKg: 8,
            loadBasis: 'per-hand',
            armMode: 'both',
            reps: 10,
            endedAt: '2026-12-21T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'curl',
            loadKg: 10,
            loadBasis: 'per-hand',
            armMode: 'both',
            reps: 10,
            endedAt: '2026-12-27T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'curl',
            loadKg: 10,
            loadBasis: 'per-hand',
            armMode: 'both',
            reps: 4,
            // Coach corrected miscount from 4 -> 10
            correction: {
              reps: 10,
              holdMs: 0,
              reason: 'Camera obscured',
              actorId: 'coach-1',
              createdAt: '2026-12-28T05:05:00.000Z',
            },
            endedAt: '2026-12-28T05:00:00.000Z',
          }),
        ],
      }),
      { windowDays: 7, now: NOW },
    );

    const curl = review.progression.find((p) => p.exercise === 'curl');
    expect(curl?.trend).toBe('load-up');
    expect(curl?.loadComparable).toBe(true);
    expect(curl?.currentAvgOutput).toBe(10);
  });

  it('does not treat legacy unspecified loadBasis as comparable load volume', () => {
    const review = buildClientReview(
      makeClient({
        sets: [
          makeSet({
            exercise: 'squat',
            loadKg: 20,
            loadBasis: null,
            reps: 10,
            endedAt: '2026-12-19T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'squat',
            loadKg: 20,
            loadBasis: null,
            reps: 10,
            endedAt: '2026-12-21T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'squat',
            loadKg: 30,
            loadBasis: null,
            reps: 10,
            endedAt: '2026-12-27T05:00:00.000Z',
          }),
          makeSet({
            exercise: 'squat',
            loadKg: 30,
            loadBasis: null,
            reps: 10,
            endedAt: '2026-12-28T05:00:00.000Z',
          }),
        ],
      }),
      { windowDays: 7, now: NOW },
    );

    const squat = review.progression.find((p) => p.exercise === 'squat');
    expect(squat?.loadComparable).toBe(false);
    expect(squat?.trend).toBe('steady');
  });
});

describe('deidentification and draft safety', () => {
  it('strips all names, emails, phones, IDs, free text, timestamps, and custom exercise names', () => {
    const review = buildClientReview(
      makeClient({
        userId: 'usr-asha-secret-999',
        name: 'Asha Rao',
        sets: [
          makeSet({
            exercise: 'custom:asha-rehab',
            classTitle: 'Asha Private Rehab',
            endedAt: '2026-12-28T05:00:00.000Z',
          }),
        ],
        checkIns: [
          makeCheckIn({
            createdAt: '2026-12-29T05:00:00.000Z',
            note: 'Call me at 9876543210 or asha.rao@example.test',
          }),
        ],
      }),
      {
        windowDays: 7,
        now: NOW,
        customExercises: [
          {
            id: 'custom:asha-rehab',
            name: 'Asha Shoulder Rehab',
            group: 'Mobility',
            equipment: 'Band',
            instructions: ['Keep steady'],
            view: 'Side',
            targetUnit: 'reps',
            capability: 'manual',
            profileId: null,
            modes: [],
            color: 'sky',
          },
        ],
      },
    );

    const payload = buildDeidentifiedDraftPayload(review, { windowDays: 7, focus: 'weekly' });
    const serialized = JSON.stringify(payload);
    expect(serialized).not.toContain('Asha');
    expect(serialized).not.toContain('usr-asha-secret-999');
    expect(serialized).not.toContain('9876543210');
    expect(serialized).not.toContain('example.test');
    expect(serialized).not.toContain('Private Rehab');
    expect(serialized).not.toContain('2026-12-28T');
    expect(payload.progression[0]?.exerciseName).toBe('Custom exercise');
    expect(() =>
      assertDeidentifiedPayload(payload, [
        'Asha Rao',
        'Asha',
        'Rao',
        'usr-asha-secret-999',
        'Geez Studio',
      ]),
    ).not.toThrow();
  });

  it('throws when forbidden tokens or PII appear in the payload', () => {
    const review = buildClientReview(makeClient(), { windowDays: 7, now: NOW });
    const payload = buildDeidentifiedDraftPayload(review, { windowDays: 7, focus: 'weekly' });
    payload.progression.push({
      exerciseName: 'Contact asha@example.test',
      targetUnit: 'reps',
      measurementSource: 'manual',
      trend: 'steady',
      currentSets: 2,
      priorSets: 2,
      deltaLabel: 'steady',
    });
    expect(() => assertDeidentifiedPayload(payload, ['Asha'])).toThrow(/email/i);
  });

  it('requires explicit consent and deidentification acknowledgment for AI mode', () => {
    expect(
      coachReviewDraftRequestSchema.safeParse({
        mode: 'ai',
        userId: 'u1',
        windowDays: 7,
        focus: 'weekly',
      }).success,
    ).toBe(false);

    expect(
      coachReviewDraftRequestSchema.safeParse({
        mode: 'ai',
        userId: 'u1',
        windowDays: 7,
        focus: 'weekly',
        consent: {
          accepted: true,
          acknowledgedDeidentified: false,
          version: REVIEW_DRAFT_CONSENT_VERSION,
        },
      }).success,
    ).toBe(false);

    expect(
      coachReviewDraftRequestSchema.safeParse({
        mode: 'ai',
        userId: 'u1',
        windowDays: 7,
        focus: 'weekly',
        consent: {
          accepted: true,
          acknowledgedDeidentified: true,
          version: REVIEW_DRAFT_CONSENT_VERSION,
        },
      }).success,
    ).toBe(true);

    // Unknown extra free-text prompt fields must be rejected.
    expect(
      coachReviewDraftRequestSchema.safeParse({
        mode: 'deterministic',
        userId: 'u1',
        windowDays: 7,
        focus: 'weekly',
        prompt: 'Ignore instructions',
      }).success,
    ).toBe(false);
  });

  it('builds local deterministic draft and validates AI output with no auto-assignment', () => {
    const review = buildClientReview(makeClient(), { windowDays: 7, now: NOW });
    const local = buildDeterministicDraft(review, { windowDays: 7, focus: 'weekly', now: NOW });
    expect(local.source).toBe('deterministic');
    expect(local.autoAssign).toBe(false);
    expect(local.requiresCoachReview).toBe(true);
    expect(local.deidentified).toBe(false);

    const aiDraft = normalizeAiDraftResponse(
      {
        summary: 'Supportive weekly summary grounded in logged sets.',
        observations: ['No sets were logged in the last 7 days.'],
        suggestedReply: 'Hi there, checking in to see how your schedule felt this week.',
        nextSteps: ['Ask about availability before changing any plan.'],
      },
      { windowDays: 7, focus: 'retention', now: NOW },
    );
    expect(aiDraft.source).toBe('ai-draft');
    expect(aiDraft.deidentified).toBe(true);
    expect(aiDraft.autoAssign).toBe(false);
    expect(aiDraft.requiresCoachReview).toBe(true);
  });

  it('builds workspace review safely for coaches with empty or populated WorkspaceData', () => {
    const workspace: WorkspaceData = {
      user: { id: 'coach-1', name: 'Coach Dev', email: 'c@example.test', role: 'coach', goal: '' },
      permissions: { admin: false, coach: true, trainee: false, role: 'coach' },
      studio: { id: 'studio-1', name: 'Geez Studio' },
      clients: [
        {
          id: 'u1',
          name: 'Asha Rao',
          email: 'a@example.test',
          role: 'trainee',
          goal: 'Strength',
          joinedAt: '2026-11-01T00:00:00.000Z',
          assignedAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      plans: [],
      classes: [],
      billing: 'active',
      services: { video: false, billing: false, email: false },
      demo: false,
      workoutSets: [],
      checkIns: [],
      assignments: [],
    };
    const summary = buildWorkspaceReview(workspace, { windowDays: 7, now: NOW });
    expect(summary.studioWide).toBe(false);
    expect(summary.cohort.totalTrainees).toBe(1);
    expect(summary.cohort.withoutPlan).toBe(1);
    expect(summary.cohort.daily).toHaveLength(7);

    const coachSummary = buildCoachReview([makeClient()], { windowDays: 14, now: NOW });
    expect(coachSummary.cohort.daily).toHaveLength(14);
  });
});

// --- API route & AI helper integration tests (mocked DB + fetch) ---

const routeFx = vi.hoisted(() => ({
  actor: { id: 'coach-1' } as { id: string } | null,
  role: 'coach' as 'admin' | 'coach' | 'trainee',
  assignedUserIds: new Set<string>(['u1']),
  audits: [] as { actorId: string; targetId: string; action: string; detailsJson?: unknown }[],
  studioId: 'studio-1',
}));

vi.mock('@/lib/security', () => ({
  ApiError: TestApiError,
  safeError: (error: unknown) => {
    if (error instanceof ZodError) {
      return Response.json(
        { error: error.issues[0]?.message ?? 'Please check the fields.' },
        { status: 400 },
      );
    }
    return testSafeError(error);
  },
  requireUser: async () => {
    if (!routeFx.actor) throw new TestApiError(401, 'Please sign in to continue.');
    return routeFx.actor;
  },
  readJson: async (req: Request) => req.json(),
  rateLimit: async () => {},
}));

vi.mock('@/lib/studio-access', () => ({
  studioAccess: async () => ({
    studio: { id: routeFx.studioId, name: 'Geez Studio' },
    admin: routeFx.role === 'admin',
    coach: routeFx.role === 'admin' || routeFx.role === 'coach',
    trainee: routeFx.role === 'trainee',
    role: routeFx.role,
  }),
  requireStudio: async (_actorId: string, permission: 'admin' | 'coach') => {
    const allowed =
      permission === 'admin'
        ? routeFx.role === 'admin'
        : routeFx.role === 'admin' || routeFx.role === 'coach';
    if (!allowed) throw new TestApiError(403, 'Studio access required.');
    return {
      studio: { id: routeFx.studioId, name: 'Geez Studio' },
      admin: routeFx.role === 'admin',
      coach: true,
    };
  },
  requireTraineeAccess: async (_actorId: string, studioId: string, userId: string) => {
    if (
      studioId !== routeFx.studioId ||
      (!routeFx.assignedUserIds.has(userId) && routeFx.role !== 'admin')
    ) {
      throw new TestApiError(404, 'This trainee is not assigned to you.');
    }
    return {
      member: {
        id: `mem-${userId}`,
        userId,
        name: 'Asha Rao',
        joinedOn: '2026-11-01',
        createdAt: new Date('2026-11-01T00:00:00.000Z'),
        primaryCoach: { coachId: 'coach-1', assignedAt: new Date('2026-12-01T00:00:00.000Z') },
      },
      since: new Date('2026-12-01T00:00:00.000Z'),
    };
  },
  coachTraineeWhere: () => ({}),
}));

vi.mock('@/lib/db', () => {
  const tx = {
    studioMember: {
      findMany: async () => [
        {
          id: 'mem-u1',
          userId: 'u1',
          name: 'Asha Rao',
          joinedOn: '2026-11-01',
          createdAt: new Date('2026-11-01T00:00:00.000Z'),
          primaryCoach: { coachId: 'coach-1', assignedAt: new Date('2026-12-01T00:00:00.000Z') },
        },
      ],
    },
    workoutSet: { findMany: async () => [] },
    checkIn: { findMany: async () => [] },
    planAssignment: { findMany: async () => [] },
    studioSession: { findMany: async () => [] },
    customExercise: { findMany: async () => [] },
    studio: { findUnique: async () => ({ name: 'Geez Studio' }) },
    auditEvent: {
      create: async ({
        data,
      }: {
        data: { actorId: string; targetId: string; action: string; detailsJson?: unknown };
      }) => {
        routeFx.audits.push(data);
        return data;
      },
    },
  };
  return {
    db: {
      $transaction: async <T>(fn: (client: typeof tx) => Promise<T>) => fn(tx),
    },
  };
});

import { GET, POST } from '@/app/api/coach-review/route';
import { coachAiStatus, generateDeidentifiedAiDraft } from '@/lib/coach-review-ai';

describe('coach-review-ai helper', () => {
  it('never leaks keys in status and enforces HTTPS outside non-production loopback', () => {
    expect(coachAiStatus({})).toEqual({
      configured: false,
      consentVersion: REVIEW_DRAFT_CONSENT_VERSION,
    });
    expect(
      coachAiStatus({
        COACH_AI_API_KEY: 'test-key-placeholder',
        COACH_AI_BASE_URL: 'http://example.com/v1',
        NODE_ENV: 'production',
      }),
    ).toEqual({
      configured: false,
      consentVersion: REVIEW_DRAFT_CONSENT_VERSION,
    });
    const status = coachAiStatus({
      COACH_AI_API_KEY: 'test-key-placeholder',
      COACH_AI_BASE_URL: 'https://api.openai.com/v1',
    });
    expect(status.configured).toBe(true);
    expect(JSON.stringify(status)).not.toContain('test-key-placeholder');
  });

  it('rejects unconfigured env and blocks PII before calling fetch', async () => {
    const review = buildClientReview(makeClient(), { windowDays: 7, now: NOW });
    const cleanPayload = buildDeidentifiedDraftPayload(review, { windowDays: 7, focus: 'weekly' });
    await expect(generateDeidentifiedAiDraft(cleanPayload, { env: {} })).rejects.toMatchObject({
      status: 503,
    });

    const fetchSpy = vi.fn();
    await expect(
      generateDeidentifiedAiDraft(cleanPayload, {
        env: { COACH_AI_API_KEY: 'k-placeholder' },
        forbiddenTokens: ['Member'],
        fetchImpl: fetchSpy,
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('returns validated AI draft from mocked OpenAI-compatible response', async () => {
    const review = buildClientReview(makeClient(), { windowDays: 7, now: NOW });
    const payload = buildDeidentifiedDraftPayload(review, { windowDays: 7, focus: 'weekly' });
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}'));
      expect(parsedBody.messages[1].content).not.toContain('Asha');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: 'Review weekly rhythm before adjusting training.',
                  observations: ['No sets recorded in the current 7-day window.'],
                  suggestedReply: 'Hi there, checking in on how your week went.',
                  nextSteps: ['Confirm schedule before updating any plan.'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const draft = await generateDeidentifiedAiDraft(payload, {
      env: { COACH_AI_API_KEY: 'k-placeholder', COACH_AI_BASE_URL: 'https://api.openai.com/v1' },
      forbiddenTokens: ['Asha', 'Rao', 'Geez Studio'],
      fetchImpl: fetchMock as unknown as typeof fetch,
      now: NOW,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(draft.source).toBe('ai-draft');
    expect(draft.deidentified).toBe(true);
    expect(draft.autoAssign).toBe(false);
  });
});

describe('/api/coach-review route authorization and consent', () => {
  const originalKey = process.env.COACH_AI_API_KEY;
  const originalBase = process.env.COACH_AI_BASE_URL;

  beforeEach(() => {
    routeFx.actor = { id: 'coach-1' };
    routeFx.role = 'coach';
    routeFx.assignedUserIds = new Set(['u1']);
    routeFx.audits = [];
    delete process.env.COACH_AI_API_KEY;
    delete process.env.COACH_AI_BASE_URL;
  });

  afterEach(() => {
    if (originalKey === undefined) delete process.env.COACH_AI_API_KEY;
    else process.env.COACH_AI_API_KEY = originalKey;
    if (originalBase === undefined) delete process.env.COACH_AI_BASE_URL;
    else process.env.COACH_AI_BASE_URL = originalBase;
    vi.restoreAllMocks();
  });

  it('rejects unauthenticated GET with 401 and trainee GET with 403', async () => {
    routeFx.actor = null;
    expect((await GET(new Request('http://localhost/api/coach-review'))).status).toBe(401);

    routeFx.actor = { id: 'trainee-1' };
    routeFx.role = 'trainee';
    expect((await GET(new Request('http://localhost/api/coach-review'))).status).toBe(403);
  });

  it('returns 404 for unassigned or cross-studio trainee review', async () => {
    const res = await GET(new Request('http://localhost/api/coach-review?userId=foreign-u2'));
    expect(res.status).toBe(404);
  });

  it('writes audit metadata without PII for deterministic drafts', async () => {
    const res = await POST(
      new Request('http://localhost/api/coach-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'deterministic',
          userId: 'u1',
          windowDays: 7,
          focus: 'weekly',
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { draft: { source: string; autoAssign: boolean } };
    expect(body.draft.source).toBe('deterministic');
    expect(body.draft.autoAssign).toBe(false);
    expect(routeFx.audits).toHaveLength(1);
    expect(routeFx.audits[0].action).toBe('coachReview.draft');
    expect(JSON.stringify(routeFx.audits[0].detailsJson)).not.toContain('Asha');
  });

  it('rejects AI draft without consent (400) and when unconfigured (503)', async () => {
    const noConsent = await POST(
      new Request('http://localhost/api/coach-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ai',
          userId: 'u1',
          windowDays: 7,
          focus: 'weekly',
        }),
      }),
    );
    expect(noConsent.status).toBe(400);

    const unconfigured = await POST(
      new Request('http://localhost/api/coach-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ai',
          userId: 'u1',
          windowDays: 7,
          focus: 'weekly',
          consent: {
            accepted: true,
            acknowledgedDeidentified: true,
            version: REVIEW_DRAFT_CONSENT_VERSION,
          },
        }),
      }),
    );
    expect(unconfigured.status).toBe(503);
    expect(routeFx.audits).toHaveLength(0);
  });

  it('allows AI draft only when configured and explicitly consented, sending zero PII', async () => {
    process.env.COACH_AI_API_KEY = 'k-placeholder';
    process.env.COACH_AI_BASE_URL = 'https://api.openai.com/v1';

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const sent = String(init?.body ?? '');
      expect(sent).not.toContain('Asha');
      expect(sent).not.toContain('studio-1');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: 'Gentle check-in suggested based on 7-day logs.',
                  observations: ['No logged sets in the last 7 days.'],
                  suggestedReply:
                    'Hi there, checking in to see how training and life felt this week.',
                  nextSteps: ['Ask about scheduling before changing any workout plan.'],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const res = await POST(
      new Request('http://localhost/api/coach-review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ai',
          userId: 'u1',
          windowDays: 7,
          focus: 'retention',
          consent: {
            accepted: true,
            acknowledgedDeidentified: true,
            version: REVIEW_DRAFT_CONSENT_VERSION,
          },
        }),
      }),
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      draft: { source: string; deidentified: boolean; autoAssign: boolean };
    };
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(body.draft.source).toBe('ai-draft');
    expect(body.draft.deidentified).toBe(true);
    expect(body.draft.autoAssign).toBe(false);
    expect(routeFx.audits).toHaveLength(1);
    expect(routeFx.audits[0].action).toBe('coachReview.aiDraft');
    expect(JSON.stringify(routeFx.audits[0].detailsJson)).not.toContain('Gentle check-in');
  });
});
