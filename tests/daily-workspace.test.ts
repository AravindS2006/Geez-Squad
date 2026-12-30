import { describe, expect, it } from 'vitest';
import { demoData } from '../src/lib/demo';
import { emptyJournal } from '../src/lib/daily-check-in';
import {
  buildCoachDailyView,
  buildMemberDailyView,
  summarizeTodayNutrition,
} from '../src/lib/daily-workspace';
import { emptyNutritionProfile, type NutritionEntry } from '../src/lib/nutrition';
import type { CheckInView, ClassView, WorkoutSetView, WorkspaceData } from '../src/lib/types';

// 2026-10-12 06:00 UTC = 11:30 IST (same studio day 2026-10-12).
const NOW = Date.parse('2026-10-12T06:00:00.000Z');

function makeSession(overrides: Partial<ClassView> = {}): ClassView {
  return {
    id: 'session-1',
    title: 'Strength foundations',
    startsAt: '2026-10-12T09:00:00.000Z',
    duration: 45,
    capacity: 1,
    status: 'scheduled',
    exercise: 'squat',
    revision: 0,
    paused: false,
    startedAt: null,
    endedAt: null,
    coachId: 'coach-1',
    coachName: 'Alex Morgan',
    planId: null,
    participants: [],
    ...overrides,
  };
}

function makeCheckIn(overrides: Partial<CheckInView> = {}): CheckInView {
  return {
    id: 'ci-1',
    userId: 'ava',
    userName: 'Ava Thompson',
    energy: 4,
    soreness: 2,
    effort: null,
    sleepHours: null,
    bodyweightKg: null,
    note: '',
    journal: null,
    createdAt: new Date(NOW - 2 * 3600000).toISOString(),
    ...overrides,
  };
}

function makeSet(overrides: Partial<WorkoutSetView> = {}): WorkoutSetView {
  return {
    id: 'set-1',
    clientId: 'set-1',
    userId: 'ava',
    userName: 'Ava Thompson',
    classId: null,
    classTitle: null,
    revision: 0,
    exercise: 'squat',
    ruleVersion: 'profile-v12',
    setNumber: 1,
    target: 10,
    reps: 10,
    holdMs: 0,
    activeMs: 60000,
    trackedMs: 55000,
    formScore: 84,
    qualityScore: 90,
    rangeDegrees: 105,
    repSeconds: 2.5,
    confidence: 0.9,
    rejectedReps: 0,
    loadKg: null,
    completed: true,
    startedAt: '2026-10-12T04:00:00.000Z',
    endedAt: '2026-10-12T04:01:00.000Z',
    ...overrides,
  };
}

function emptyWorkspace(role: 'coach' | 'trainee'): WorkspaceData {
  return {
    demo: false,
    user: {
      id: role === 'coach' ? 'coach-1' : 'member-1',
      name: role === 'coach' ? 'Alex Morgan' : 'Riya Nair',
      email: `${role}@example.test`,
      role,
      goal: 'Move well every day',
    },
    permissions: {
      admin: false,
      coach: role === 'coach',
      trainee: role === 'trainee',
      role,
    },
    studio: { id: 'studio-1', name: 'Geez Squad' },
    clients: [],
    plans: [],
    classes: [],
    billing: 'inactive',
    services: { video: false, billing: false, email: false },
    workoutSets: [],
    checkIns: [],
    assignments: [],
  };
}

describe('buildCoachDailyView', () => {
  it('separates today sessions from later upcoming sessions and respects viewer timezone', () => {
    const data = demoData();
    data.classes = [
      makeSession({
        id: 'live-1',
        status: 'live',
        startsAt: '2026-10-11T23:30:00.000Z',
        planId: 'foundation',
        participants: [
          { id: 'ava', name: 'Ava Thompson', helpRequested: false, metric: null, summary: null },
        ],
      }),
      makeSession({
        id: 'today-ist',
        startsAt: '2026-10-12T17:30:00.000Z', // 23:00 IST on 2026-10-12
        planId: 'foundation',
        participants: [
          { id: 'leo', name: 'Leo Martinez', helpRequested: false, metric: null, summary: null },
        ],
      }),
      makeSession({
        id: 'tomorrow-ist',
        startsAt: '2026-10-12T20:00:00.000Z', // 01:30 IST on 2026-10-13
        planId: 'foundation',
      }),
      makeSession({
        id: 'missed',
        startsAt: '2026-10-12T03:00:00.000Z',
        duration: 45,
      }),
      makeSession({
        id: 'done',
        status: 'completed',
        startsAt: '2026-10-12T04:00:00.000Z',
      }),
    ];

    const ist = buildCoachDailyView(data, 'Asia/Kolkata', NOW);
    expect(ist.todaySessions.map((s) => s.id)).toEqual(['live-1', 'today-ist']);
    expect(ist.upcomingLater.map((s) => s.id)).toEqual(['tomorrow-ist']);
    expect(ist.nextSession?.id).toBe('live-1');

    const utc = buildCoachDailyView(data, 'UTC', NOW);
    expect(utc.todaySessions.map((s) => s.id)).toEqual(['live-1', 'today-ist', 'tomorrow-ist']);
    expect(utc.upcomingLater).toEqual([]);
  });

  it('surfaces preparation gaps and preserves read-only session permissions', () => {
    const data = demoData();
    data.assignments = [
      { userId: 'ava', planId: 'foundation', assignedAt: new Date(NOW).toISOString() },
    ];
    data.classes = [
      makeSession({
        id: 'read-only-gap',
        permissions: { canManage: false, hostId: 'other-coach' },
        planId: null,
        workout: [],
        participants: [],
      }),
      makeSession({
        id: 'snapshot-ok',
        planId: null,
        workout: [{ exercise: 'squat', sets: 3, reps: 10, rest: 60 }],
        participants: [
          { id: 'ava', name: 'Ava Thompson', helpRequested: false, metric: null, summary: null },
        ],
      }),
    ];

    const view = buildCoachDailyView(data, 'UTC', NOW);
    const readOnlyPlan = view.prepItems.find((item) => item.id === 'session-plan:read-only-gap');
    const readOnlyRoster = view.prepItems.find(
      (item) => item.id === 'session-roster:read-only-gap',
    );
    expect(readOnlyPlan?.canManage).toBe(false);
    expect(readOnlyRoster?.canManage).toBe(false);
    expect(view.prepItems.some((item) => item.id === 'session-plan:snapshot-ok')).toBe(false);
    expect(view.prepItems.some((item) => item.id === 'session-roster:snapshot-ok')).toBe(false);
    expect(view.prepItems.some((item) => item.id === 'trainee-plan:ava')).toBe(false);
    expect(view.prepItems.some((item) => item.id === 'trainee-plan:leo')).toBe(true);
  });

  it('prioritizes self-reported alerts including journal flags without inventing alerts', () => {
    const data = demoData();
    data.assignments = data.clients.map((c) => ({
      userId: c.id,
      planId: 'foundation',
      assignedAt: new Date(NOW - 86400000).toISOString(),
    }));
    data.clients = data.clients.map((c) => ({
      ...c,
      joinedAt: new Date(NOW - 86400000).toISOString(),
      coachNote: c.id === 'leo' ? 'Watch left knee depth' : '',
    }));
    data.checkIns = [
      makeCheckIn({
        id: 'leo-stress',
        userId: 'leo',
        userName: 'Leo Martinez',
        energy: 4,
        soreness: 2,
        journal: { ...emptyJournal, stress: true },
      }),
      makeCheckIn({
        id: 'ava-stale',
        userId: 'ava',
        energy: 1,
        soreness: 5,
        createdAt: new Date(NOW - 30 * 3600000).toISOString(),
      }),
      makeCheckIn({
        id: 'mia-future',
        userId: 'mia',
        energy: 1,
        soreness: 5,
        createdAt: new Date(NOW + 3600000).toISOString(),
      }),
      makeCheckIn({
        id: 'noah-skipped',
        userId: 'noah',
        energy: 4,
        soreness: 1,
        journal: { ...emptyJournal },
      }),
    ];

    const view = buildCoachDailyView(data, 'Asia/Kolkata', NOW);
    expect(view.followUps.map((row) => row.person.id)).toEqual(['leo']);
    expect(view.followUps[0].followUpReasons).toContain('Stress');
    expect(view.followUps[0].hasCoachNote).toBe(true);
    expect(view.roster.find((row) => row.person.id === 'ava')?.hasAlert).toBe(false);
    expect(view.roster.find((row) => row.person.id === 'mia')?.hasAlert).toBe(false);
    expect(view.roster.find((row) => row.person.id === 'noah')?.hasAlert).toBe(false);
  });

  it('keeps missing metrics unknown on an empty coach workspace', () => {
    const view = buildCoachDailyView(emptyWorkspace('coach'), 'Asia/Kolkata', NOW);
    expect(view.hasClients).toBe(false);
    expect(view.nextSession).toBeNull();
    expect(view.metrics.find((m) => m.id === 'today-sessions')?.value).toBe('0');
    for (const id of ['check-ins', 'prep-gaps', 'follow-ups']) {
      const metric = view.metrics.find((m) => m.id === id);
      expect(metric?.value).toBe('—');
      expect(metric?.unknown).toBe(true);
    }
  });
});

describe('buildMemberDailyView', () => {
  it('prioritizes live session over today session, assigned plan, and check-in', () => {
    const base = emptyWorkspace('trainee');
    base.plans = [
      {
        id: 'p1',
        name: 'Mobility & strength',
        description: 'Daily foundation',
        blocks: [{ exercise: 'squat', sets: 3, reps: 10, rest: 60 }],
      },
    ];
    base.assignments = [
      { userId: base.user.id, planId: 'p1', assignedAt: new Date(NOW).toISOString() },
    ];

    expect(buildMemberDailyView(base, 'Asia/Kolkata', NOW).nextAction.kind).toBe('assigned-plan');

    base.classes = [makeSession({ id: 'soon', startsAt: '2026-10-13T09:00:00.000Z' })];
    expect(buildMemberDailyView(base, 'Asia/Kolkata', NOW).nextAction.kind).toBe(
      'upcoming-session',
    );

    base.classes.push(makeSession({ id: 'today', startsAt: '2026-10-12T10:00:00.000Z' }));
    expect(buildMemberDailyView(base, 'Asia/Kolkata', NOW).nextAction.kind).toBe('today-session');

    base.classes.push(
      makeSession({ id: 'live', status: 'live', startsAt: '2026-10-12T05:50:00.000Z' }),
    );
    const liveView = buildMemberDailyView(base, 'Asia/Kolkata', NOW);
    expect(liveView.nextAction.kind).toBe('live-session');
    expect(liveView.nextAction.ctaLabel).toBe('Join session');
  });

  it('keeps missing metrics unknown instead of zero for a brand-new member', () => {
    const view = buildMemberDailyView(emptyWorkspace('trainee'), 'Asia/Kolkata', NOW);
    expect(view.hasOwnSets).toBe(false);
    expect(view.nextAction.kind).toBe('check-in');
    for (const metric of view.metrics) {
      expect(metric.value).toBe('—');
      expect(metric.unknown).toBe(true);
    }
  });

  it('computes tracked metrics strictly from the member’s own saved sets and check-ins', () => {
    const data = emptyWorkspace('trainee');
    data.workoutSets = [
      makeSet({ id: 'own-1', userId: data.user.id, endedAt: '2026-10-12T04:00:00.000Z' }),
      makeSet({ id: 'other-1', userId: 'someone-else', endedAt: '2026-10-12T04:00:00.000Z' }),
      makeSet({
        id: 'old-1',
        userId: data.user.id,
        endedAt: '2026-10-01T04:00:00.000Z',
      }),
    ];
    data.checkIns = [
      makeCheckIn({
        userId: data.user.id,
        energy: 3,
        soreness: 2,
        sleepHours: null,
        createdAt: '2026-10-12T02:00:00.000Z',
      }),
    ];

    const view = buildMemberDailyView(data, 'Asia/Kolkata', NOW);
    expect(view.hasOwnSets).toBe(true);
    expect(view.metrics.find((m) => m.id === 'training-days')?.value).toBe('1');
    expect(view.metrics.find((m) => m.id === 'completed-sets')?.value).toBe('1');
    expect(view.metrics.find((m) => m.id === 'active-time')?.value).toBe('1 min');
    expect(view.metrics.find((m) => m.id === 'check-in-energy')?.value).toBe('3/5');
    expect(view.metrics.find((m) => m.id === 'check-in-energy')?.detail).toBe('Soreness 2/5');
  });
});

describe('summarizeTodayNutrition', () => {
  const entry = (overrides: Partial<NutritionEntry & { byCoach?: boolean }> = {}) => ({
    id: '11111111-1111-4111-8111-111111111111',
    date: '2026-10-12',
    meal: 'Breakfast' as const,
    description: 'Idli and sambar',
    calories: null,
    protein: null,
    carbs: null,
    fat: null,
    waterMl: 0,
    ...overrides,
  });

  it('keeps unentered calories, protein, and water unknown rather than zero', () => {
    const empty = summarizeTodayNutrition([], { ...emptyNutritionProfile }, '2026-10-12');
    expect(empty.entryCount).toBe(0);
    expect(empty.calories.value).toBeNull();
    expect(empty.protein.value).toBeNull();
    expect(empty.waterMl.value).toBeNull();
    expect(empty.shareWithCoach).toBe(false);

    const partial = summarizeTodayNutrition(
      [
        entry({ date: '2026-10-11', calories: 500, protein: 25, waterMl: 500 }),
        entry({ byCoach: true }),
      ],
      { ...emptyNutritionProfile, calories: 2000, shareWithCoach: true },
      '2026-10-12',
    );
    expect(partial.entryCount).toBe(1);
    expect(partial.byCoachCount).toBe(1);
    expect(partial.shareWithCoach).toBe(true);
    expect(partial.calories.value).toBeNull();
    expect(partial.calories.target).toBe(2000);
    expect(partial.protein.value).toBeNull();
    expect(partial.waterMl.value).toBeNull();
  });

  it('sums known entries for today only', () => {
    const summary = summarizeTodayNutrition(
      [
        entry({ id: 'a', calories: 420, protein: 18, waterMl: 0 }),
        entry({ id: 'b', meal: 'Water', description: 'Water 500 ml', waterMl: 500 }),
      ],
      { ...emptyNutritionProfile, protein: 90, waterMl: 2500 },
      '2026-10-12',
    );
    expect(summary.entryCount).toBe(2);
    expect(summary.calories.value).toBe(420);
    expect(summary.protein.value).toBe(18);
    expect(summary.waterMl.value).toBe(500);
    expect(summary.protein.target).toBe(90);
    expect(summary.waterMl.target).toBe(2500);
  });
});
