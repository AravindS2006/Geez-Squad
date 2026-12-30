import type {
  AssignmentView,
  CheckInView,
  ClientView,
  Plan,
  WorkoutSetView,
  WorkspaceData,
} from './types';
import { traineeInsight } from './coaching-insights';
import {
  effectiveWorkoutSet,
  loadVolume,
  summarizeWorkouts,
  supportsLoadVolume,
} from './progress-metrics';
import { isHoldExercise } from './exercise-profiles';

/**
 * Honest classification of how a workout set was recorded.
 * Missing `measurementSource` on historical rows stays `'legacy'` rather than
 * being inferred as camera-counted or manually entered.
 */
export type MeasurementBucket = 'camera' | 'manual' | 'legacy';

export const SOURCE_META: Record<
  MeasurementBucket,
  { label: string; shortLabel: string; description: string }
> = {
  camera: {
    label: 'Camera (beta)',
    shortLabel: 'Camera',
    description: 'On-device pose counting assistant (beta estimate)',
  },
  manual: {
    label: 'Manual & timed',
    shortLabel: 'Manual',
    description: 'Self-reported reps or timed holds',
  },
  legacy: {
    label: 'Legacy (unspecified)',
    shortLabel: 'Legacy',
    description: 'Older record saved before measurement source was tagged',
  },
};

export function classifySource(set: Pick<WorkoutSetView, 'measurementSource'>): MeasurementBucket {
  if (set.measurementSource === 'manual' || set.measurementSource === 'timer') return 'manual';
  if (set.measurementSource === 'automatic') return 'camera';
  return 'legacy';
}

export function sourceBadgeText(set: Pick<WorkoutSetView, 'measurementSource'>): string {
  if (set.measurementSource === 'timer') return 'Timed';
  if (set.measurementSource === 'manual') return 'Manual';
  if (set.measurementSource === 'automatic') return 'Camera beta';
  return 'Legacy';
}

export function targetRate(completed: number, total: number): number | null {
  if (total <= 0) return null;
  return Math.round((Math.max(0, Math.min(completed, total)) / total) * 100);
}

const dayKey = (time: number, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(time);

export type ActivitySourceBucket = {
  key: string;
  label: string;
  totalMinutes: number;
  cameraMinutes: number;
  manualMinutes: number;
  legacyMinutes: number;
  totalSets: number;
  cameraSets: number;
  manualSets: number;
  legacySets: number;
};

export type ActivitySourceSeries = {
  buckets: ActivitySourceBucket[];
  weekly: boolean;
  maxMinutes: number;
  activeBuckets: number;
  peakBucket: ActivitySourceBucket | null;
  longestActiveRun: number;
  avgMinutesPerActiveBucket: number | null;
  totalMinutes: number;
};

/**
 * Bucket observed active training time by calendar day (or week when days > 60)
 * in the viewer's time zone, split strictly by recorded measurement source.
 * Empty buckets stay zero rather than being interpolated.
 */
export function activitySourceSeries(
  sets: Pick<WorkoutSetView, 'endedAt' | 'activeMs' | 'measurementSource'>[],
  days: number,
  timeZone: string,
  now = Date.now(),
): ActivitySourceSeries {
  const safeDays = Math.max(1, Math.round(days));
  const weekly = safeDays > 60;
  const span = weekly ? Math.min(52, Math.ceil(safeDays / 7)) : safeDays;
  const step = weekly ? 7 : 1;
  const labelFmt = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short' });
  const raw: {
    key: string;
    label: string;
    cameraMs: number;
    manualMs: number;
    legacyMs: number;
    cameraSets: number;
    manualSets: number;
    legacySets: number;
  }[] = [];
  const index = new Map<string, number>();
  for (let i = span - 1; i >= 0; i--) {
    const time = now - i * step * 86400000;
    const key = dayKey(time, timeZone);
    raw.push({
      key,
      label: labelFmt.format(time),
      cameraMs: 0,
      manualMs: 0,
      legacyMs: 0,
      cameraSets: 0,
      manualSets: 0,
      legacySets: 0,
    });
    for (let d = 0; d < step; d++) {
      index.set(dayKey(time - d * 86400000, timeZone), raw.length - 1);
    }
  }
  for (const set of sets) {
    const at = Date.parse(set.endedAt);
    if (!Number.isFinite(at)) continue;
    const slot = index.get(dayKey(at, timeZone));
    if (slot === undefined) continue;
    const ms = Math.max(0, set.activeMs);
    const bucket = classifySource(set);
    const target = raw[slot];
    if (bucket === 'camera') {
      target.cameraMs += ms;
      target.cameraSets += 1;
    } else if (bucket === 'manual') {
      target.manualMs += ms;
      target.manualSets += 1;
    } else {
      target.legacyMs += ms;
      target.legacySets += 1;
    }
  }
  const round1 = (value: number) => Math.round(value * 10) / 10;
  const buckets: ActivitySourceBucket[] = raw.map((b) => {
    const cameraMinutes = round1(b.cameraMs / 60000);
    const manualMinutes = round1(b.manualMs / 60000);
    const legacyMinutes = round1(b.legacyMs / 60000);
    const totalMinutes = round1((b.cameraMs + b.manualMs + b.legacyMs) / 60000);
    const totalSets = b.cameraSets + b.manualSets + b.legacySets;
    return {
      key: b.key,
      label: b.label,
      totalMinutes,
      cameraMinutes,
      manualMinutes,
      legacyMinutes,
      totalSets,
      cameraSets: b.cameraSets,
      manualSets: b.manualSets,
      legacySets: b.legacySets,
    };
  });
  let maxMinutes = 0;
  let peakBucket: ActivitySourceBucket | null = null;
  let activeBuckets = 0;
  let currentRun = 0;
  let longestActiveRun = 0;
  let totalMs = 0;
  buckets.forEach((b, idx) => {
    totalMs += raw[idx].cameraMs + raw[idx].manualMs + raw[idx].legacyMs;
    if (b.totalMinutes > maxMinutes) {
      maxMinutes = b.totalMinutes;
      peakBucket = b;
    }
    if (b.totalSets > 0) {
      activeBuckets += 1;
      currentRun += 1;
      if (currentRun > longestActiveRun) longestActiveRun = currentRun;
    } else {
      currentRun = 0;
    }
  });
  const totalMinutes = round1(totalMs / 60000);
  return {
    buckets,
    weekly,
    maxMinutes,
    activeBuckets,
    peakBucket,
    longestActiveRun,
    avgMinutesPerActiveBucket: activeBuckets ? round1(totalMinutes / activeBuckets) : null,
    totalMinutes,
  };
}

export type SourceStats = {
  source: MeasurementBucket;
  sets: number;
  completedSets: number;
  activeMinutes: number;
  reps: number;
  holdSeconds: number;
  sharePercent: number;
};

export type SourceBreakdownResult = {
  items: SourceStats[];
  totalSets: number;
  totalMinutes: number;
  hasMixedSources: boolean;
  dominant: MeasurementBucket | null;
};

/** Counts sets, active time, reps and holds per recorded measurement source. */
export function sourceBreakdown(sets: WorkoutSetView[]): SourceBreakdownResult {
  const counts: Record<
    MeasurementBucket,
    { sets: number; completed: number; activeMs: number; reps: number; holdMs: number }
  > = {
    camera: { sets: 0, completed: 0, activeMs: 0, reps: 0, holdMs: 0 },
    manual: { sets: 0, completed: 0, activeMs: 0, reps: 0, holdMs: 0 },
    legacy: { sets: 0, completed: 0, activeMs: 0, reps: 0, holdMs: 0 },
  };
  for (const original of sets) {
    const s = effectiveWorkoutSet(original);
    const bucket = classifySource(s);
    const row = counts[bucket];
    row.sets += 1;
    if (s.completed) row.completed += 1;
    row.activeMs += Math.max(0, s.activeMs);
    row.reps += Math.max(0, s.reps);
    row.holdMs += Math.max(0, s.holdMs);
  }
  const totalSets = counts.camera.sets + counts.manual.sets + counts.legacy.sets;
  const totalMs = counts.camera.activeMs + counts.manual.activeMs + counts.legacy.activeMs;
  const order: MeasurementBucket[] = ['camera', 'manual', 'legacy'];
  const items: SourceStats[] = order.map((source) => {
    const row = counts[source];
    return {
      source,
      sets: row.sets,
      completedSets: row.completed,
      activeMinutes: Math.round((row.activeMs / 60000) * 10) / 10,
      reps: row.reps,
      holdSeconds: Math.round(row.holdMs / 1000),
      sharePercent: totalSets ? Math.round((row.sets / totalSets) * 100) : 0,
    };
  });
  const present = items.filter((item) => item.sets > 0);
  const dominant = present.length ? [...present].sort((a, b) => b.sets - a.sets)[0].source : null;
  return {
    items,
    totalSets,
    totalMinutes: Math.round((totalMs / 60000) * 10) / 10,
    hasMixedSources: present.length > 1,
    dominant,
  };
}

export type WindowTrendSplit = {
  recentSets: number;
  priorSets: number;
  recentMinutes: number;
  priorMinutes: number;
  recentCompletionRate: number | null;
  priorCompletionRate: number | null;
  minuteDelta: number;
  minuteDeltaPercent: number | null;
  setDelta: number;
  completionDeltaPts: number | null;
};

/**
 * Compares the more recent half of the loaded window to its earlier half.
 * Returns null when the window is too short, incomplete/paginated, or either half
 * lacks saved sets — so we never invent a trend from partial history.
 */
export function windowTrendSplit(
  sets: WorkoutSetView[],
  days: number,
  now = Date.now(),
  incompleteWindow = false,
): WindowTrendSplit | null {
  if (incompleteWindow || days < 14 || sets.length < 2) return null;
  const halfMs = (days / 2) * 86400000;
  const start = now - days * 86400000;
  const midpoint = now - halfMs;
  let recentSets = 0,
    recentCompleted = 0,
    recentMs = 0,
    priorSets = 0,
    priorCompleted = 0,
    priorMs = 0;
  for (const original of sets) {
    const s = effectiveWorkoutSet(original);
    const at = Date.parse(s.endedAt);
    if (!Number.isFinite(at) || at < start || at > now) continue;
    if (at >= midpoint) {
      recentSets += 1;
      if (s.completed) recentCompleted += 1;
      recentMs += Math.max(0, s.activeMs);
    } else {
      priorSets += 1;
      if (s.completed) priorCompleted += 1;
      priorMs += Math.max(0, s.activeMs);
    }
  }
  if (!recentSets || !priorSets) return null;
  const recentMinutes = Math.round((recentMs / 60000) * 10) / 10;
  const priorMinutes = Math.round((priorMs / 60000) * 10) / 10;
  const recentCompletionRate = targetRate(recentCompleted, recentSets);
  const priorCompletionRate = targetRate(priorCompleted, priorSets);
  const minuteDelta = Math.round((recentMinutes - priorMinutes) * 10) / 10;
  const minuteDeltaPercent =
    priorMinutes > 0 ? Math.round(((recentMinutes - priorMinutes) / priorMinutes) * 100) : null;
  return {
    recentSets,
    priorSets,
    recentMinutes,
    priorMinutes,
    recentCompletionRate,
    priorCompletionRate,
    minuteDelta,
    minuteDeltaPercent,
    setDelta: recentSets - priorSets,
    completionDeltaPts:
      recentCompletionRate !== null && priorCompletionRate !== null
        ? recentCompletionRate - priorCompletionRate
        : null,
  };
}

export type ExerciseTrendPoint = {
  id: string;
  endedAt: string;
  source: MeasurementBucket;
  hold: boolean;
  amount: number;
  target: number;
  completed: boolean;
  qualityScore: number | null;
  formScore: number | null;
  rangeDegrees: number | null;
  repSeconds: number | null;
  loadKg: number | null;
  loadVolume: number | null;
  corrected: boolean;
};

export type ExerciseTrend = {
  points: ExerciseTrendPoint[];
  hold: boolean;
  sources: MeasurementBucket[];
  outputValues: number[];
  volumeValues: (number | null)[];
  qualityValues: (number | null)[];
  formValues: (number | null)[];
  rangeValues: (number | null)[];
  bestAmount: number | null;
  bestVolume: number | null;
  hasLoadVolume: boolean;
  hasCameraScores: boolean;
  correctedCount: number;
};

/**
 * Strictly per-exercise, per-ruleVersion chronological trend series.
 * Never blends measurements across rule versions, and never attributes camera
 * quality/form values to manual/timed records.
 */
export function exerciseTrend(
  sets: WorkoutSetView[],
  exercise: string,
  ruleVersion: string,
  maxPoints = 12,
): ExerciseTrend {
  const matching = sets
    .filter((s) => s.exercise === exercise && s.ruleVersion === ruleVersion)
    .map(effectiveWorkoutSet)
    .sort((a, b) => Date.parse(a.endedAt) - Date.parse(b.endedAt))
    .slice(-Math.max(1, maxPoints));
  const hold = matching.some((s) => s.targetUnit === 'seconds' || isHoldExercise(s.exercise));
  const sourceSet = new Set<MeasurementBucket>();
  const points: ExerciseTrendPoint[] = matching.map((s) => {
    const source = classifySource(s);
    sourceSet.add(source);
    const setIsHold = s.targetUnit === 'seconds' || isHoldExercise(s.exercise);
    const amount = setIsHold ? Math.round(s.holdMs / 1000) : s.reps;
    const isCameraLike = source !== 'manual';
    const vol = supportsLoadVolume(s) ? Math.round(loadVolume(s) * 10) / 10 : null;
    return {
      id: s.id,
      endedAt: s.endedAt,
      source,
      hold: setIsHold,
      amount,
      target: s.target,
      completed: s.completed,
      qualityScore: isCameraLike && s.qualityScore !== null ? Math.round(s.qualityScore) : null,
      formScore: isCameraLike && s.formScore !== null ? Math.round(s.formScore) : null,
      rangeDegrees: isCameraLike && s.rangeDegrees !== null ? Math.round(s.rangeDegrees) : null,
      repSeconds: isCameraLike && s.repSeconds !== null ? Math.round(s.repSeconds * 10) / 10 : null,
      loadKg: s.loadKg,
      loadVolume: vol,
      corrected: !!s.correction,
    };
  });
  const amounts = points.map((p) => p.amount);
  const volumes = points.map((p) => p.loadVolume).filter((v): v is number => v !== null);
  const qualityValues = points.map((p) => p.qualityScore);
  const formValues = points.map((p) => p.formScore);
  const rangeValues = points.map((p) => p.rangeDegrees);
  return {
    points,
    hold,
    sources: (['camera', 'manual', 'legacy'] as MeasurementBucket[]).filter((src) =>
      sourceSet.has(src),
    ),
    outputValues: amounts,
    volumeValues: points.map((p) => p.loadVolume),
    qualityValues,
    formValues,
    rangeValues,
    bestAmount: amounts.length ? Math.max(...amounts) : null,
    bestVolume: volumes.length ? Math.max(...volumes) : null,
    hasLoadVolume: volumes.length > 0,
    hasCameraScores:
      qualityValues.some((v) => v !== null) ||
      formValues.some((v) => v !== null) ||
      rangeValues.some((v) => v !== null),
    correctedCount: points.filter((p) => p.corrected).length,
  };
}

export type CheckInSeriesPoint = {
  id: string;
  createdAt: string;
  label: string;
  energy: number;
  soreness: number;
  sleepHours: number | null;
  bodyweightKg: number | null;
  effort: number | null;
  stressed: boolean | null;
  hydrated: boolean | null;
};

export type MetricMean = {
  average: number | null;
  count: number;
  total: number;
  latest: number | null;
};

export type CheckInTrends = {
  points: CheckInSeriesPoint[];
  energy: MetricMean;
  soreness: MetricMean;
  sleepHours: MetricMean;
  bodyweightKg: MetricMean;
  effort: MetricMean;
  attentionCount: number;
};

function meanOf(values: (number | null)[]): MetricMean {
  const present = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const latest = present.length ? present[present.length - 1] : null;
  const average = present.length
    ? Math.round((present.reduce((sum, v) => sum + v, 0) / present.length) * 10) / 10
    : null;
  return { average, count: present.length, total: values.length, latest };
}

/**
 * Chronological check-in series preserving null for skipped sleep, bodyweight
 * and effort entries so missing reports never collapse into zero.
 */
export function checkInTrends(checkIns: CheckInView[], timeZone: string): CheckInTrends {
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short' });
  const ordered = [...checkIns].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
  const points: CheckInSeriesPoint[] = ordered.map((entry) => ({
    id: entry.id,
    createdAt: entry.createdAt,
    label: fmt.format(new Date(entry.createdAt)),
    energy: entry.energy,
    soreness: entry.soreness,
    sleepHours: entry.sleepHours,
    bodyweightKg: entry.bodyweightKg,
    effort: entry.effort,
    stressed: entry.journal?.stress ?? null,
    hydrated: entry.journal?.hydrated ?? null,
  }));
  const attentionCount = points.filter(
    (p) => p.energy <= 2 || p.soreness >= 4 || p.stressed === true,
  ).length;
  return {
    points,
    energy: meanOf(points.map((p) => p.energy)),
    soreness: meanOf(points.map((p) => p.soreness)),
    sleepHours: meanOf(points.map((p) => p.sleepHours)),
    bodyweightKg: meanOf(points.map((p) => p.bodyweightKg)),
    effort: meanOf(points.map((p) => p.effort)),
    attentionCount,
  };
}

export type CohortStatus = 'attention' | 'watch' | 'steady' | 'new';

export type CohortRow = {
  person: ClientView;
  status: CohortStatus;
  reasons: string[];
  hasCheckInAlert: boolean;
  hasPlan: boolean;
  isQuiet: boolean;
  recentCheckIn: CheckInView | null;
  lastTrainingAt: string | null;
  completedSets: number;
  totalSets: number;
  completionRate: number | null;
  trainingDays: number;
  activeMinutes: number;
  sourceCounts: Record<MeasurementBucket, number>;
};

export function coachCohortRows(params: {
  data: Pick<WorkspaceData, 'clients' | 'workoutSets' | 'checkIns' | 'assignments' | 'plans'>;
  sets: WorkoutSetView[];
  byUser?: Record<string, ReturnType<typeof summarizeWorkouts>>;
  timeZone: string;
  now?: number;
}): CohortRow[] {
  const { data, sets, byUser, timeZone, now = Date.now() } = params;
  const rows: CohortRow[] = data.clients.map((person) => {
    const insight = traineeInsight(
      {
        ...data,
        user: person,
        studio: null,
        classes: [],
        billing: 'active',
        services: { video: false, billing: false, email: false },
        demo: false,
      } as WorkspaceData,
      person,
      now,
    );
    const personLoadedSets = sets.filter((s) => s.userId === person.id);
    const summary = byUser?.[person.id] ?? summarizeWorkouts(personLoadedSets, timeZone);
    const sourceCounts: Record<MeasurementBucket, number> = { camera: 0, manual: 0, legacy: 0 };
    for (const s of personLoadedSets) sourceCounts[classifySource(s)] += 1;
    const hasCheckInAlert = insight.reasons.some((r) => r.endsWith('reported'));
    const hasPlan = !!insight.plan;
    const isQuiet = insight.reasons.includes('No saved activity in 7 days');
    const isNew = now - Date.parse(person.joinedAt) < 7 * 86400000;
    const status: CohortStatus = hasCheckInAlert
      ? 'attention'
      : isQuiet || !hasPlan
        ? 'watch'
        : isNew && summary.sets === 0
          ? 'new'
          : 'steady';
    return {
      person,
      status,
      reasons: insight.reasons,
      hasCheckInAlert,
      hasPlan,
      isQuiet,
      recentCheckIn: insight.recentCheckIn,
      lastTrainingAt: insight.lastTrainingAt,
      completedSets: summary.completedSets,
      totalSets: summary.sets,
      completionRate: targetRate(summary.completedSets, summary.sets),
      trainingDays: summary.trainingDays,
      activeMinutes: Math.round((summary.activeMs / 60000) * 10) / 10,
      sourceCounts,
    };
  });
  const rank: Record<CohortStatus, number> = { attention: 0, watch: 1, new: 2, steady: 3 };
  return rows.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      b.reasons.length - a.reasons.length ||
      b.activeMinutes - a.activeMinutes ||
      a.person.name.localeCompare(b.person.name),
  );
}

export type ComparisonItem = {
  key: string;
  label: string;
  current: number | null;
  previous: number | null;
  unit: string;
  prefix?: string;
  hint?: string;
};

type ComparableWeek = {
  sessions: number;
  activeMinutes: number;
  kcal: number;
  reps: number;
  form: number | null;
};

/**
 * Paired comparison metrics for WeeklyProgress. Keeps coach-only camera form
 * estimates strictly gated by `includeForm`.
 */
export function weekComparisonMetrics(
  thisWeek: ComparableWeek,
  lastWeek: ComparableWeek,
  includeForm: boolean,
): ComparisonItem[] {
  const items: ComparisonItem[] = [
    {
      key: 'sessions',
      label: 'Sessions',
      current: thisWeek.sessions,
      previous: lastWeek.sessions,
      unit: '',
    },
    {
      key: 'minutes',
      label: 'Active time',
      current: thisWeek.activeMinutes,
      previous: lastWeek.activeMinutes,
      unit: ' min',
    },
    {
      key: 'kcal',
      label: 'Energy (est.)',
      current: thisWeek.kcal,
      previous: lastWeek.kcal,
      unit: ' kcal',
      prefix: '~',
      hint: 'MET estimate from active time and bodyweight',
    },
    {
      key: 'reps',
      label: 'Reps',
      current: thisWeek.reps,
      previous: lastWeek.reps,
      unit: '',
    },
  ];
  if (includeForm && (thisWeek.form !== null || lastWeek.form !== null)) {
    items.push({
      key: 'form',
      label: 'Form estimate',
      current: thisWeek.form,
      previous: lastWeek.form,
      unit: '%',
      hint: 'Coach-only camera assistant (beta)',
    });
  }
  return items;
}

export type ClientLookup = { assignments: AssignmentView[]; plans: Plan[] };
