import { describe, expect, it } from 'vitest';
import {
  activitySourceSeries,
  checkInTrends,
  classifySource,
  exerciseTrend,
  sourceBadgeText,
  sourceBreakdown,
  targetRate,
  weekComparisonMetrics,
  windowTrendSplit,
} from '../src/lib/progress-visuals';
import type { CheckInView, WorkoutSetView } from '../src/lib/types';

const tz = 'Asia/Kolkata';
const now = Date.parse('2026-12-30T12:00:00.000Z');

function makeSet(patch: Partial<WorkoutSetView> = {}): WorkoutSetView {
  const endedAt = patch.endedAt ?? '2026-12-30T08:00:00.000Z';
  return {
    id: patch.id ?? `set-${endedAt}`,
    clientId: patch.clientId ?? `client-${endedAt}`,
    userId: patch.userId ?? 'u1',
    userName: patch.userName ?? 'Anu',
    classId: patch.classId ?? null,
    classTitle: patch.classTitle ?? null,
    revision: 1,
    exercise: 'squat',
    ruleVersion: 'squat-v2',
    setNumber: 1,
    target: 10,
    reps: 10,
    holdMs: 0,
    activeMs: 60000,
    trackedMs: 55000,
    formScore: 84,
    qualityScore: 88,
    rangeDegrees: 95,
    repSeconds: 2.5,
    confidence: 0.9,
    rejectedReps: 0,
    loadKg: null,
    loadBasis: null,
    completed: true,
    startedAt: endedAt,
    endedAt,
    ...patch,
  };
}

function makeCheckIn(patch: Partial<CheckInView> = {}): CheckInView {
  return {
    id: patch.id ?? 'c1',
    userId: 'u1',
    userName: 'Anu',
    energy: 3,
    soreness: 2,
    effort: null,
    sleepHours: null,
    bodyweightKg: null,
    note: '',
    journal: null,
    createdAt: '2026-12-30T06:00:00.000Z',
    ...patch,
  };
}

describe('classification and target rate helpers', () => {
  it('classifies measurement sources without inventing missing metadata', () => {
    expect(classifySource({ measurementSource: 'automatic' })).toBe('camera');
    expect(classifySource({ measurementSource: 'manual' })).toBe('manual');
    expect(classifySource({ measurementSource: 'timer' })).toBe('manual');
    expect(classifySource({ measurementSource: undefined })).toBe('legacy');

    expect(sourceBadgeText({ measurementSource: 'automatic' })).toBe('Camera beta');
    expect(sourceBadgeText({ measurementSource: 'manual' })).toBe('Manual');
    expect(sourceBadgeText({ measurementSource: 'timer' })).toBe('Timed');
    expect(sourceBadgeText({ measurementSource: undefined })).toBe('Legacy');
  });

  it('computes bounded percentage or null when denominator is zero', () => {
    expect(targetRate(5, 0)).toBeNull();
    expect(targetRate(15, 10)).toBe(100);
    expect(targetRate(-2, 10)).toBe(0);
    expect(targetRate(3, 4)).toBe(75);
  });
});

describe('activitySourceSeries', () => {
  it('buckets active time by day and source while preserving zero buckets', () => {
    const sets = [
      makeSet({
        id: 's1',
        endedAt: '2026-12-30T08:00:00.000Z',
        activeMs: 120000,
        measurementSource: 'automatic',
      }),
      makeSet({
        id: 's2',
        endedAt: '2026-12-30T09:00:00.000Z',
        activeMs: 60000,
        measurementSource: 'manual',
      }),
      makeSet({
        id: 's3',
        endedAt: '2026-12-29T08:00:00.000Z',
        activeMs: 90000,
        measurementSource: undefined,
      }),
    ];
    const series = activitySourceSeries(sets, 7, tz, now);
    expect(series.weekly).toBe(false);
    expect(series.buckets).toHaveLength(7);
    expect(series.activeBuckets).toBe(2);
    expect(series.longestActiveRun).toBe(2);
    expect(series.peakBucket?.totalMinutes).toBe(3);
    expect(series.peakBucket?.cameraMinutes).toBe(2);
    expect(series.peakBucket?.manualMinutes).toBe(1);
    expect(series.totalMinutes).toBe(4.5);
    expect(series.avgMinutesPerActiveBucket).toBe(2.3);
    expect(series.buckets.slice(0, 5).every((b) => b.totalMinutes === 0)).toBe(true);
  });

  it('switches to weekly buckets for windows over 60 days', () => {
    const series = activitySourceSeries([], 90, tz, now);
    expect(series.weekly).toBe(true);
    expect(series.buckets.length).toBe(13);
    expect(series.avgMinutesPerActiveBucket).toBeNull();
    expect(series.peakBucket).toBeNull();
  });

  it('computes totalMinutes from raw ms without cumulative rounding drift', () => {
    const sets = Array.from({ length: 10 }, (_, i) =>
      makeSet({
        id: `drift-${i}`,
        endedAt: new Date(now - i * 86400000).toISOString(),
        activeMs: 2600, // 0.0433 min each -> rounds to 0.0 per bucket, 0.4 total
        measurementSource: 'manual',
      }),
    );
    const series = activitySourceSeries(sets, 14, tz, now);
    expect(series.totalMinutes).toBe(0.4);
  });
});

describe('sourceBreakdown', () => {
  it('separates camera, manual/timed, and legacy sets and applies corrections', () => {
    const sets = [
      makeSet({ id: 'a', measurementSource: 'automatic', reps: 10, activeMs: 60000 }),
      makeSet({
        id: 'b',
        measurementSource: 'manual',
        reps: 8,
        activeMs: 60000,
        correction: {
          reps: 12,
          holdMs: 0,
          reason: 'Missed count',
          actorId: 'coach',
          createdAt: '2026-12-30T10:00:00.000Z',
        },
      }),
      makeSet({ id: 'c', measurementSource: undefined, reps: 5, activeMs: 60000 }),
    ];
    const result = sourceBreakdown(sets);
    expect(result.totalSets).toBe(3);
    expect(result.totalMinutes).toBe(3);
    expect(result.hasMixedSources).toBe(true);
    expect(result.items.find((i) => i.source === 'manual')?.reps).toBe(12);
    expect(result.items.find((i) => i.source === 'camera')?.sharePercent).toBe(33);
  });
});

describe('windowTrendSplit', () => {
  it('returns null for short windows, incomplete pages, or missing halves', () => {
    const oneRecent = [makeSet({ id: 'r', endedAt: '2026-12-29T08:00:00.000Z' })];
    const twoRecent = [...oneRecent, makeSet({ id: 'r2', endedAt: '2026-12-28T08:00:00.000Z' })];
    expect(windowTrendSplit(twoRecent, 7, now)).toBeNull();
    expect(windowTrendSplit(twoRecent, 14, now)).toBeNull();

    const both = [
      makeSet({ id: 'p', endedAt: '2026-12-10T08:00:00.000Z', activeMs: 60000, completed: false }),
      makeSet({ id: 'r', endedAt: '2026-12-28T08:00:00.000Z', activeMs: 120000, completed: true }),
    ];
    expect(windowTrendSplit(both, 30, now, true)).toBeNull();
    expect(windowTrendSplit(both, 30, now, false)).toEqual({
      recentSets: 1,
      priorSets: 1,
      recentMinutes: 2,
      priorMinutes: 1,
      recentCompletionRate: 100,
      priorCompletionRate: 0,
      minuteDelta: 1,
      minuteDeltaPercent: 100,
      setDelta: 0,
      completionDeltaPts: 100,
    });
  });
});

describe('exerciseTrend', () => {
  it('filters strictly by ruleVersion and nulls camera scores on manual sets', () => {
    const sets = [
      makeSet({
        id: 'old-v1',
        ruleVersion: 'squat-v1',
        endedAt: '2026-12-27T08:00:00.000Z',
        reps: 99,
      }),
      makeSet({
        id: 'manual',
        ruleVersion: 'squat-v2',
        measurementSource: 'manual',
        endedAt: '2026-12-28T08:00:00.000Z',
        reps: 10,
        qualityScore: 95,
        formScore: 95,
        loadKg: 20,
        loadBasis: 'total',
      }),
      makeSet({
        id: 'camera',
        ruleVersion: 'squat-v2',
        measurementSource: 'automatic',
        endedAt: '2026-12-29T08:00:00.000Z',
        reps: 12,
        qualityScore: 86,
        formScore: 82,
        loadKg: 20,
        loadBasis: 'total',
      }),
    ];
    const trend = exerciseTrend(sets, 'squat', 'squat-v2');
    expect(trend.points.map((p) => p.id)).toEqual(['manual', 'camera']);
    expect(trend.outputValues).toEqual([10, 12]);
    expect(trend.bestAmount).toBe(12);
    expect(trend.qualityValues).toEqual([null, 86]);
    expect(trend.formValues).toEqual([null, 82]);
    expect(trend.volumeValues).toEqual([200, 240]);
    expect(trend.bestVolume).toBe(240);
    expect(trend.hasLoadVolume).toBe(true);
    expect(trend.hasCameraScores).toBe(true);
  });
});

describe('checkInTrends', () => {
  it('keeps skipped optional metrics null and counts flagged entries', () => {
    const trends = checkInTrends(
      [
        makeCheckIn({
          id: 'c1',
          createdAt: '2026-12-28T06:00:00.000Z',
          energy: 2,
          soreness: 4,
          sleepHours: 6,
          effort: null,
        }),
        makeCheckIn({
          id: 'c2',
          createdAt: '2026-12-29T06:00:00.000Z',
          energy: 4,
          soreness: 1,
          sleepHours: null,
          effort: 7,
        }),
      ],
      tz,
    );
    expect(trends.attentionCount).toBe(1);
    expect(trends.energy).toEqual({ average: 3, count: 2, total: 2, latest: 4 });
    expect(trends.sleepHours).toEqual({ average: 6, count: 1, total: 2, latest: 6 });
    expect(trends.effort).toEqual({ average: 7, count: 1, total: 2, latest: 7 });
    expect(trends.bodyweightKg).toEqual({ average: null, count: 0, total: 2, latest: null });
  });
});

describe('weekComparisonMetrics', () => {
  it('gates coach-only camera form estimates behind includeForm', () => {
    const a = { sessions: 3, activeMinutes: 90, kcal: 420, reps: 120, form: 84 };
    const b = { sessions: 2, activeMinutes: 60, kcal: 280, reps: 80, form: 80 };
    expect(weekComparisonMetrics(a, b, false).some((i) => i.key === 'form')).toBe(false);
    expect(weekComparisonMetrics(a, b, true).find((i) => i.key === 'form')).toMatchObject({
      current: 84,
      previous: 80,
      unit: '%',
    });
  });
});
