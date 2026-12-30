import { z } from 'zod';
import { checkInAlerts } from './check-in-register';
import {
  exerciseDefinition,
  isAutomaticExercise,
  type ExerciseDefinition,
} from './exercise-library';
import { effectiveWorkoutSet, loadVolume, supportsLoadVolume } from './progress-metrics';
import { addDays, studioToday } from './studio-operations';
import type { CheckInView, ClientView, Plan, WorkspaceData, WorkoutSetView } from './types';

export const REVIEW_WINDOWS = [7, 14, 30] as const;
export type ReviewWindowDays = (typeof REVIEW_WINDOWS)[number];

export const REVIEW_FOCUS_OPTIONS = ['weekly', 'retention', 'progression', 'recovery'] as const;
export type ReviewFocus = (typeof REVIEW_FOCUS_OPTIONS)[number];

export const REVIEW_DRAFT_CONSENT_VERSION = 'v1' as const;

export const REVIEW_RETENTION_INACTIVE_DAYS = 7;
export const REVIEW_RECOVERY_WINDOW_MS = 48 * 3_600_000;
export const REVIEW_PROGRESSION_MIN_SETS = 2;
export const REVIEW_ACTIVITY_DROP_MIN_PRIOR_SETS = 2;

export const reviewConsentSchema = z
  .object({
    accepted: z.literal(true),
    acknowledgedDeidentified: z.literal(true),
    version: z.literal(REVIEW_DRAFT_CONSENT_VERSION),
  })
  .strict();

export type ReviewConsent = z.infer<typeof reviewConsentSchema>;

const entityIdSchema = z.string().trim().min(1).max(100);

export const coachReviewDraftRequestSchema = z.discriminatedUnion('mode', [
  z
    .object({
      mode: z.literal('deterministic'),
      studioId: entityIdSchema.optional(),
      userId: entityIdSchema,
      windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(7),
      focus: z.enum(REVIEW_FOCUS_OPTIONS).default('weekly'),
    })
    .strict(),
  z
    .object({
      mode: z.literal('ai'),
      studioId: entityIdSchema.optional(),
      userId: entityIdSchema,
      windowDays: z.union([z.literal(7), z.literal(14), z.literal(30)]).default(7),
      focus: z.enum(REVIEW_FOCUS_OPTIONS).default('weekly'),
      consent: reviewConsentSchema,
    })
    .strict(),
]);

export type CoachReviewDraftRequest = z.infer<typeof coachReviewDraftRequestSchema>;

export const aiDraftOutputSchema = z
  .object({
    summary: z.string().trim().min(10).max(500),
    observations: z.array(z.string().trim().min(4).max(240)).min(1).max(6),
    suggestedReply: z.string().trim().min(10).max(900),
    nextSteps: z.array(z.string().trim().min(4).max(240)).min(1).max(5),
  })
  .strict();

export type AiDraftOutput = z.infer<typeof aiDraftOutputSchema>;

export type ReviewPriority = 'needs-attention' | 'watch' | 'steady' | 'new';

export type RetentionSignalCode =
  'recovery-strain' | 'inactive-log' | 'activity-drop' | 'no-plan' | 'consistency-strong';

export type RetentionSignal = {
  code: RetentionSignalCode;
  severity: 'high' | 'medium' | 'positive';
  title: string;
  evidence: string;
};

export type ProgressionTrend =
  'volume-up' | 'load-up' | 'steady' | 'volume-down' | 'insufficient-data';

export type ExerciseProgressionInsight = {
  key: string;
  exercise: string;
  exerciseName: string;
  isCustom: boolean;
  ruleVersion: string;
  targetUnit: 'reps' | 'seconds';
  measurementSource: 'automatic' | 'manual' | 'timer';
  currentSets: number;
  priorSets: number;
  currentAvgOutput: number | null;
  priorAvgOutput: number | null;
  currentAvgLoadKg: number | null;
  priorAvgLoadKg: number | null;
  loadComparable: boolean;
  currentCompletionPct: number | null;
  priorCompletionPct: number | null;
  trend: ProgressionTrend;
  deltaLabel: string;
  evidence: string;
};

export type ReviewSuggestedAction = {
  id: string;
  category: 'retention' | 'progression' | 'recovery' | 'planning';
  title: string;
  rationale: string;
  evidence: string;
  autoAssign: false;
  requiresCoachReview: true;
};

export type ReviewActivitySummary = {
  currentActiveDays: number;
  priorActiveDays: number;
  currentSets: number;
  priorSets: number;
  currentCompletedSets: number;
  priorCompletedSets: number;
  currentLoggedSessions: number;
  priorLoggedSessions: number;
  currentActiveMinutes: number;
  priorActiveMinutes: number;
  daysSinceLastLog: number | null;
  lastActivityOn: string | null;
};

export type ReviewRecoverySummary = {
  checkInCount: number;
  priorCheckInCount: number;
  flaggedCount: number;
  avgEnergy: number | null;
  avgSoreness: number | null;
  avgSleepHours: number | null;
  recentAlertLabels: string[];
};

export type ClientReview = {
  userId: string;
  name: string;
  assignedAt: string | null;
  visibleSinceOn: string;
  daysVisible: number;
  hasAssignedPlan: boolean;
  assignedPlanName: string | null;
  priority: ReviewPriority;
  activity: ReviewActivitySummary;
  recovery: ReviewRecoverySummary;
  retentionSignals: RetentionSignal[];
  progression: ExerciseProgressionInsight[];
  suggestedActions: ReviewSuggestedAction[];
  /** Explicit provenance note reminding coaches that nutrition stays excluded by default. */
  privacyNote: string;
};

export type CoachReviewDailyPoint = {
  date: string;
  activeTrainees: number;
  sets: number;
  checkIns: number;
};

export type CoachReviewCohort = {
  totalTrainees: number;
  needsAttention: number;
  watch: number;
  steady: number;
  newTrainees: number;
  withoutPlan: number;
  activeTrainees: number;
  totalSets: number;
  priorTotalSets: number;
  totalCheckIns: number;
  flaggedTrainees: number;
  daily: CoachReviewDailyPoint[];
};

export type CoachReviewSummary = {
  windowDays: ReviewWindowDays;
  windowStart: string;
  windowEnd: string;
  previousWindowStart: string;
  previousWindowEnd: string;
  generatedAt: string;
  studioWide: boolean;
  cohort: CoachReviewCohort;
  trainees: ClientReview[];
};

export type CoachAiStatus = {
  configured: boolean;
  consentVersion: typeof REVIEW_DRAFT_CONSENT_VERSION;
};

export type CoachReviewApiResponse = {
  review: CoachReviewSummary;
  ai: CoachAiStatus;
};

/**
 * Strictly allowlisted aggregate payload for optional configured Gen AI drafting.
 * Contains zero names, emails, phones, user/studio IDs, coach notes, check-in free text,
 * class titles, custom exercise names, exact timestamps, or nutrition records.
 */
export type DeidentifiedReviewPayload = {
  schemaVersion: 'v1';
  roleLabel: 'Member';
  windowDays: ReviewWindowDays;
  focus: ReviewFocus;
  hasAssignedPlan: boolean;
  activity: {
    currentActiveDays: number;
    priorActiveDays: number;
    currentSets: number;
    priorSets: number;
    currentCompletedSets: number;
    priorCompletedSets: number;
    currentLoggedSessions: number;
    priorLoggedSessions: number;
    currentActiveMinutes: number;
    priorActiveMinutes: number;
    daysSinceLastLog: number | null;
  };
  recovery: {
    checkInCount: number;
    flaggedCount: number;
    avgEnergy: number | null;
    avgSoreness: number | null;
    avgSleepHours: number | null;
  };
  retentionCodes: RetentionSignalCode[];
  progression: {
    exerciseName: string;
    targetUnit: 'reps' | 'seconds';
    measurementSource: 'automatic' | 'manual' | 'timer';
    trend: ProgressionTrend;
    currentSets: number;
    priorSets: number;
    deltaLabel: string;
  }[];
};

export type CoachReviewDraft = {
  source: 'deterministic' | 'ai-draft';
  focus: ReviewFocus;
  windowDays: ReviewWindowDays;
  summary: string;
  observations: string[];
  suggestedReply: string;
  nextSteps: string[];
  caveats: string[];
  autoAssign: false;
  requiresCoachReview: true;
  deidentified: boolean;
  generatedAt: string;
};

export type ReviewLoggedSession = {
  date: string;
};

export type ReviewClientInput = {
  userId: string;
  name: string;
  assignedAt: string | null;
  joinedAt: string;
  hasAssignedPlan: boolean;
  assignedPlanName: string | null;
  sets: WorkoutSetView[];
  checkIns: CheckInView[];
  loggedSessions?: ReviewLoggedSession[];
  lastTrainingAt?: string | null;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

const avg = (values: number[]): number | null =>
  values.length ? round1(values.reduce((sum, v) => sum + v, 0) / values.length) : null;

function parseMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? null : ms;
}

function isoDayDiff(fromDate: string, toDate: string): number {
  return Math.round(
    (Date.parse(`${toDate}T12:00:00Z`) - Date.parse(`${fromDate}T12:00:00Z`)) / 86_400_000,
  );
}

function inDayRange(day: string, start: string, end: string) {
  return day >= start && day <= end;
}

function dedupeCheckInsByStudioDay(entries: CheckInView[]): CheckInView[] {
  const map = new Map<string, CheckInView>();
  const sorted = [...entries].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  for (const entry of sorted) {
    const ms = parseMs(entry.createdAt);
    if (ms === null) continue;
    const day = studioToday(new Date(ms));
    if (!map.has(day)) map.set(day, entry);
  }
  return [...map.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function unitOfSet(set: WorkoutSetView): 'reps' | 'seconds' {
  if (set.targetUnit === 'seconds' || (set.targetUnit !== 'reps' && set.holdMs > 0)) {
    return 'seconds';
  }
  return 'reps';
}

function sourceOfSet(set: WorkoutSetView): 'automatic' | 'manual' | 'timer' {
  if (set.measurementSource === 'manual' || set.measurementSource === 'timer') {
    return set.measurementSource;
  }
  return 'automatic';
}

function outputOfSet(set: WorkoutSetView, targetUnit: 'reps' | 'seconds'): number {
  return targetUnit === 'seconds' ? set.holdMs / 1000 : set.reps;
}

function comparableLoadVolume(sets: WorkoutSetView[]): number | null {
  if (!sets.length || !sets.every(supportsLoadVolume)) return null;
  const total = sets.reduce((sum, set) => sum + loadVolume(set), 0);
  return round1(total / sets.length);
}

function avgLoadKg(sets: WorkoutSetView[]): number | null {
  const loaded = sets.filter((set) => supportsLoadVolume(set) && set.loadKg !== null);
  if (!loaded.length || loaded.length !== sets.length) return null;
  return avg(loaded.map((set) => set.loadKg!));
}

function completionPct(sets: WorkoutSetView[]): number | null {
  if (!sets.length) return null;
  return Math.round((sets.filter((set) => set.completed).length / sets.length) * 100);
}

function formatUnit(targetUnit: 'reps' | 'seconds', value: number): string {
  return targetUnit === 'seconds' ? `${round1(value)}s` : `${round1(value)} reps`;
}

function buildProgressionInsights(
  currentSets: WorkoutSetView[],
  priorSets: WorkoutSetView[],
  customExercises: ExerciseDefinition[] = [],
): ExerciseProgressionInsight[] {
  type Bucket = {
    exercise: string;
    ruleVersion: string;
    targetUnit: 'reps' | 'seconds';
    measurementSource: 'automatic' | 'manual' | 'timer';
    current: WorkoutSetView[];
    prior: WorkoutSetView[];
  };

  const buckets = new Map<string, Bucket>();
  const add = (rawSet: WorkoutSetView, list: 'current' | 'prior') => {
    const set = effectiveWorkoutSet(rawSet);
    const targetUnit = unitOfSet(set);
    const measurementSource = sourceOfSet(set);
    const ruleVersion = set.ruleVersion || 'legacy';
    // Never blend different rule versions, target units, or measurement sources.
    const key = `${set.exercise}::${targetUnit}::${ruleVersion}::${measurementSource}`;
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = {
        exercise: set.exercise,
        ruleVersion,
        targetUnit,
        measurementSource,
        current: [],
        prior: [],
      };
      buckets.set(key, bucket);
    }
    bucket[list].push(set);
  };

  for (const set of currentSets) add(set, 'current');
  for (const set of priorSets) add(set, 'prior');

  const insights: ExerciseProgressionInsight[] = [];
  for (const [key, bucket] of buckets) {
    const def = exerciseDefinition(bucket.exercise, customExercises);
    const isCustom =
      !isAutomaticExercise(bucket.exercise) &&
      customExercises.some((e) => e.id === bucket.exercise);
    const currentOutputs = bucket.current.map((set) => outputOfSet(set, bucket.targetUnit));
    const priorOutputs = bucket.prior.map((set) => outputOfSet(set, bucket.targetUnit));
    const currentAvgOutput = avg(currentOutputs);
    const priorAvgOutput = avg(priorOutputs);
    const currentAvgLoadKg = avgLoadKg(bucket.current);
    const priorAvgLoadKg = avgLoadKg(bucket.prior);
    const currentLoadVol = comparableLoadVolume(bucket.current);
    const priorLoadVol = comparableLoadVolume(bucket.prior);
    const loadComparable =
      currentLoadVol !== null &&
      priorLoadVol !== null &&
      priorLoadVol > 0 &&
      bucket.current.every((s) => s.loadBasis === bucket.current[0]?.loadBasis) &&
      bucket.prior.every((s) => s.loadBasis === bucket.current[0]?.loadBasis);
    const currentCompletionPct = completionPct(bucket.current);
    const priorCompletionPct = completionPct(bucket.prior);

    let trend: ProgressionTrend = 'insufficient-data';
    let deltaLabel = `${bucket.current.length} sets vs ${bucket.prior.length} prior`;
    let evidence = `Need at least ${REVIEW_PROGRESSION_MIN_SETS} sets in each window with matching rules (${bucket.ruleVersion}) before calling a trend.`;

    if (
      bucket.current.length >= REVIEW_PROGRESSION_MIN_SETS &&
      bucket.prior.length >= REVIEW_PROGRESSION_MIN_SETS &&
      currentAvgOutput !== null &&
      priorAvgOutput !== null
    ) {
      const outputDelta = round1(currentAvgOutput - priorAvgOutput);
      const outputPct = priorAvgOutput > 0 ? (outputDelta / priorAvgOutput) * 100 : 0;
      const loadDelta =
        loadComparable && currentAvgLoadKg !== null && priorAvgLoadKg !== null
          ? round1(currentAvgLoadKg - priorAvgLoadKg)
          : null;
      const loadVolPct =
        loadComparable && currentLoadVol !== null && priorLoadVol !== null && priorLoadVol > 0
          ? ((currentLoadVol - priorLoadVol) / priorLoadVol) * 100
          : null;

      if (loadDelta !== null && loadDelta > 0 && outputPct >= -5) {
        trend = 'load-up';
        deltaLabel = `+${loadDelta} kg avg load`;
        evidence = `Avg external load moved from ${priorAvgLoadKg} kg to ${currentAvgLoadKg} kg (${bucket.current[0].loadBasis}) across ${bucket.current.length} vs ${bucket.prior.length} sets.`;
      } else if ((loadVolPct !== null && loadVolPct >= 5) || outputPct >= 10) {
        trend = 'volume-up';
        deltaLabel = `${outputDelta >= 0 ? '+' : ''}${formatUnit(bucket.targetUnit, outputDelta)}/set`;
        evidence = `Avg output rose from ${formatUnit(bucket.targetUnit, priorAvgOutput)} to ${formatUnit(bucket.targetUnit, currentAvgOutput)} per set (${bucket.current.length} vs ${bucket.prior.length} sets, ${bucket.ruleVersion}).`;
      } else if (outputPct <= -15) {
        trend = 'volume-down';
        deltaLabel = `${formatUnit(bucket.targetUnit, outputDelta)}/set`;
        evidence = `Avg output shifted from ${formatUnit(bucket.targetUnit, priorAvgOutput)} to ${formatUnit(bucket.targetUnit, currentAvgOutput)} per set (${bucket.current.length} vs ${bucket.prior.length} sets, ${bucket.ruleVersion}). Review load, fatigue, or time constraints.`;
      } else {
        trend = 'steady';
        deltaLabel = `Steady (${formatUnit(bucket.targetUnit, currentAvgOutput)}/set)`;
        evidence = `Avg output stayed consistent (${formatUnit(bucket.targetUnit, priorAvgOutput)} → ${formatUnit(bucket.targetUnit, currentAvgOutput)} per set across ${bucket.current.length} vs ${bucket.prior.length} sets, ${bucket.ruleVersion}).`;
      }
    }

    insights.push({
      key,
      exercise: bucket.exercise,
      exerciseName: def.name,
      isCustom,
      ruleVersion: bucket.ruleVersion,
      targetUnit: bucket.targetUnit,
      measurementSource: bucket.measurementSource,
      currentSets: bucket.current.length,
      priorSets: bucket.prior.length,
      currentAvgOutput,
      priorAvgOutput,
      currentAvgLoadKg,
      priorAvgLoadKg,
      loadComparable,
      currentCompletionPct,
      priorCompletionPct,
      trend,
      deltaLabel,
      evidence,
    });
  }

  const trendRank: Record<ProgressionTrend, number> = {
    'volume-down': 4,
    'load-up': 3,
    'volume-up': 2,
    steady: 1,
    'insufficient-data': 0,
  };

  return insights.sort(
    (a, b) =>
      trendRank[b.trend] - trendRank[a.trend] ||
      b.currentSets - a.currentSets ||
      a.exerciseName.localeCompare(b.exerciseName),
  );
}

/**
 * Builds an evidence-based retention and progression review for a single trainee.
 * Strictly filters sets and check-ins to `assignedAt` when provided (non-admin coach scope).
 */
export function buildClientReview(
  input: ReviewClientInput,
  options: {
    windowDays?: ReviewWindowDays;
    now?: Date;
    customExercises?: ExerciseDefinition[];
  } = {},
): ClientReview {
  const windowDays = options.windowDays ?? 7;
  const now = options.now ?? new Date();
  const nowMs = now.getTime();
  const windowEnd = studioToday(now);
  const windowStart = addDays(windowEnd, -(windowDays - 1));
  const previousWindowEnd = addDays(windowStart, -1);
  const previousWindowStart = addDays(previousWindowEnd, -(windowDays - 1));

  const assignedMs = parseMs(input.assignedAt);
  const joinedMs = parseMs(input.joinedAt) ?? nowMs;
  const visibleStartMs = assignedMs !== null ? Math.max(assignedMs, 0) : joinedMs;
  const visibleSinceOn = studioToday(new Date(Math.min(visibleStartMs, nowMs)));
  const daysVisible = Math.max(0, isoDayDiff(visibleSinceOn, windowEnd));

  // Defense-in-depth: exclude pre-assignment sets/check-ins for non-admin coach views.
  const authorizedSets = input.sets.filter((set) => {
    const startMs = parseMs(set.startedAt) ?? parseMs(set.endedAt);
    const endMs = parseMs(set.endedAt);
    if (startMs === null || endMs === null || endMs > nowMs) return false;
    if (assignedMs !== null && startMs < assignedMs) return false;
    return true;
  });

  const authorizedCheckIns = dedupeCheckInsByStudioDay(
    input.checkIns.filter((entry) => {
      const ms = parseMs(entry.createdAt);
      if (ms === null || ms > nowMs) return false;
      if (assignedMs !== null && ms < assignedMs) return false;
      return true;
    }),
  );

  const authorizedSessions = (input.loggedSessions ?? []).filter(
    (session) => session.date >= visibleSinceOn && session.date <= windowEnd,
  );

  const currentSets = authorizedSets.filter((set) =>
    inDayRange(studioToday(new Date(set.endedAt)), windowStart, windowEnd),
  );
  const priorSets = authorizedSets.filter((set) =>
    inDayRange(studioToday(new Date(set.endedAt)), previousWindowStart, previousWindowEnd),
  );

  const currentSessions = authorizedSessions.filter((s) =>
    inDayRange(s.date, windowStart, windowEnd),
  );
  const priorSessions = authorizedSessions.filter((s) =>
    inDayRange(s.date, previousWindowStart, previousWindowEnd),
  );

  const activeDaySet = new Set<string>();
  for (const set of currentSets) {
    const eff = effectiveWorkoutSet(set);
    if (eff.reps > 0 || eff.holdMs > 0) activeDaySet.add(studioToday(new Date(eff.endedAt)));
  }
  for (const session of currentSessions) activeDaySet.add(session.date);

  const priorActiveDaySet = new Set<string>();
  for (const set of priorSets) {
    const eff = effectiveWorkoutSet(set);
    if (eff.reps > 0 || eff.holdMs > 0) priorActiveDaySet.add(studioToday(new Date(eff.endedAt)));
  }
  for (const session of priorSessions) priorActiveDaySet.add(session.date);

  const activityDates: string[] = [];
  for (const set of authorizedSets) {
    const eff = effectiveWorkoutSet(set);
    if (eff.reps > 0 || eff.holdMs > 0) activityDates.push(studioToday(new Date(eff.endedAt)));
  }
  for (const session of authorizedSessions) activityDates.push(session.date);
  const fallbackLastMs = parseMs(input.lastTrainingAt);
  if (
    fallbackLastMs !== null &&
    fallbackLastMs <= nowMs &&
    (assignedMs === null || fallbackLastMs >= assignedMs)
  ) {
    activityDates.push(studioToday(new Date(fallbackLastMs)));
  }
  activityDates.sort((a, b) => b.localeCompare(a));
  const lastActivityOn = activityDates[0] ?? null;
  const daysSinceLastLog = lastActivityOn
    ? Math.max(0, isoDayDiff(lastActivityOn, windowEnd))
    : null;

  const activity: ReviewActivitySummary = {
    currentActiveDays: activeDaySet.size,
    priorActiveDays: priorActiveDaySet.size,
    currentSets: currentSets.length,
    priorSets: priorSets.length,
    currentCompletedSets: currentSets.map(effectiveWorkoutSet).filter((s) => s.completed).length,
    priorCompletedSets: priorSets.map(effectiveWorkoutSet).filter((s) => s.completed).length,
    currentLoggedSessions: currentSessions.length,
    priorLoggedSessions: priorSessions.length,
    currentActiveMinutes: Math.round(currentSets.reduce((sum, s) => sum + s.activeMs, 0) / 60_000),
    priorActiveMinutes: Math.round(priorSets.reduce((sum, s) => sum + s.activeMs, 0) / 60_000),
    daysSinceLastLog,
    lastActivityOn,
  };

  const currentCheckIns = authorizedCheckIns.filter((entry) =>
    inDayRange(studioToday(new Date(entry.createdAt)), windowStart, windowEnd),
  );
  const priorCheckIns = authorizedCheckIns.filter((entry) =>
    inDayRange(studioToday(new Date(entry.createdAt)), previousWindowStart, previousWindowEnd),
  );

  const flaggedInWindow = currentCheckIns.filter((entry) => checkInAlerts(entry).length > 0);
  const recentEntry =
    currentCheckIns.find((entry) => {
      const ms = parseMs(entry.createdAt);
      return ms !== null && nowMs - ms <= REVIEW_RECOVERY_WINDOW_MS;
    }) ?? null;
  const recentAlerts = checkInAlerts(recentEntry);

  const recovery: ReviewRecoverySummary = {
    checkInCount: currentCheckIns.length,
    priorCheckInCount: priorCheckIns.length,
    flaggedCount: flaggedInWindow.length,
    avgEnergy: avg(currentCheckIns.map((e) => e.energy)),
    avgSoreness: avg(currentCheckIns.map((e) => e.soreness)),
    avgSleepHours: avg(
      currentCheckIns
        .map((e) => e.sleepHours)
        .filter((v): v is number => v !== null && Number.isFinite(v)),
    ),
    recentAlertLabels: recentAlerts.map((a) => a.label),
  };

  const retentionSignals: RetentionSignal[] = [];

  if (
    recentAlerts.some((a) => a.column === 'Energy' || a.column === 'Soreness') ||
    flaggedInWindow.length >= 2
  ) {
    retentionSignals.push({
      code: 'recovery-strain',
      severity: 'high',
      title: 'Recovery check-in flagged',
      evidence: recentAlerts.length
        ? `Recent check-in (within 48h): ${recentAlerts.map((a) => a.label).join(' · ')}.`
        : `${flaggedInWindow.length} of ${currentCheckIns.length} check-ins in the last ${windowDays} days reported recovery strain.`,
    });
  }

  if (
    daysVisible >= REVIEW_RETENTION_INACTIVE_DAYS &&
    (daysSinceLastLog === null || daysSinceLastLog >= REVIEW_RETENTION_INACTIVE_DAYS)
  ) {
    retentionSignals.push({
      code: 'inactive-log',
      severity: 'high',
      title: 'No recent saved activity',
      evidence: lastActivityOn
        ? `No logged workout sets or floor sessions since ${lastActivityOn} (${daysSinceLastLog} days). Absence of a log does not mean a missed session.`
        : `No logged workout sets or floor sessions since ${visibleSinceOn}. Absence of a log does not mean a missed session.`,
    });
  } else if (
    daysVisible >= windowDays * 2 &&
    activity.priorSets >= REVIEW_ACTIVITY_DROP_MIN_PRIOR_SETS &&
    activity.currentSets <= Math.floor(activity.priorSets * 0.5)
  ) {
    retentionSignals.push({
      code: 'activity-drop',
      severity: 'medium',
      title: 'Logged volume dipped vs prior window',
      evidence: `${activity.currentSets} logged sets in the last ${windowDays} days vs ${activity.priorSets} in the prior ${windowDays} days. Check schedule or fatigue before changing the plan.`,
    });
  }

  if (!input.hasAssignedPlan) {
    retentionSignals.push({
      code: 'no-plan',
      severity: 'medium',
      title: 'No workout plan assigned',
      evidence: 'This trainee has no active workout plan assigned in this studio.',
    });
  }

  if (
    activity.currentActiveDays >= 3 &&
    !retentionSignals.some((signal) => signal.severity === 'high')
  ) {
    retentionSignals.push({
      code: 'consistency-strong',
      severity: 'positive',
      title: 'Consistent training rhythm',
      evidence: `${activity.currentActiveDays} active days logged (${activity.currentCompletedSets}/${activity.currentSets} sets completed) in the last ${windowDays} days.`,
    });
  }

  const progression = buildProgressionInsights(currentSets, priorSets, options.customExercises);

  const highCount = retentionSignals.filter((s) => s.severity === 'high').length;
  const mediumCount = retentionSignals.filter((s) => s.severity === 'medium').length;
  const priority: ReviewPriority =
    highCount > 0
      ? 'needs-attention'
      : mediumCount > 0
        ? 'watch'
        : daysVisible < REVIEW_RETENTION_INACTIVE_DAYS && activity.currentSets === 0
          ? 'new'
          : 'steady';

  const suggestedActions: ReviewSuggestedAction[] = [];
  for (const signal of retentionSignals) {
    if (signal.code === 'recovery-strain') {
      suggestedActions.push({
        id: `${input.userId}:action:recovery`,
        category: 'recovery',
        title: `Check recovery readiness with ${input.name}`,
        rationale: 'Ask how sleep, soreness, and stress feel before progressing load.',
        evidence: signal.evidence,
        autoAssign: false,
        requiresCoachReview: true,
      });
    } else if (signal.code === 'inactive-log') {
      suggestedActions.push({
        id: `${input.userId}:action:check-in`,
        category: 'retention',
        title: `Send a supportive check-in to ${input.name}`,
        rationale: 'Confirm scheduling or friction before making any program changes.',
        evidence: signal.evidence,
        autoAssign: false,
        requiresCoachReview: true,
      });
    } else if (signal.code === 'activity-drop') {
      suggestedActions.push({
        id: `${input.userId}:action:volume`,
        category: 'retention',
        title: `Review weekly schedule with ${input.name}`,
        rationale:
          'Explore whether reduced logged volume reflects travel, fatigue, or unlogged sessions.',
        evidence: signal.evidence,
        autoAssign: false,
        requiresCoachReview: true,
      });
    } else if (signal.code === 'no-plan') {
      suggestedActions.push({
        id: `${input.userId}:action:plan`,
        category: 'planning',
        title: `Consider assigning a workout plan for ${input.name}`,
        rationale:
          'Nothing is assigned automatically. Choose and assign a plan manually when ready.',
        evidence: signal.evidence,
        autoAssign: false,
        requiresCoachReview: true,
      });
    }
  }

  const downProgression = progression.find((item) => item.trend === 'volume-down');
  if (downProgression) {
    suggestedActions.push({
      id: `${input.userId}:action:prog-down:${downProgression.exercise}`,
      category: 'progression',
      title: `Review ${downProgression.exerciseName} demand`,
      rationale: 'Output declined across comparable sets; check fatigue, technique, or target.',
      evidence: downProgression.evidence,
      autoAssign: false,
      requiresCoachReview: true,
    });
  }

  const upProgression = progression.find(
    (item) => item.trend === 'load-up' || item.trend === 'volume-up',
  );
  if (upProgression && highCount === 0) {
    suggestedActions.push({
      id: `${input.userId}:action:prog-up:${upProgression.exercise}`,
      category: 'progression',
      title: `Acknowledge progress on ${upProgression.exerciseName}`,
      rationale: 'Positive comparable trend; decide manually whether to hold or advance next week.',
      evidence: upProgression.evidence,
      autoAssign: false,
      requiresCoachReview: true,
    });
  }

  return {
    userId: input.userId,
    name: input.name,
    assignedAt: input.assignedAt,
    visibleSinceOn,
    daysVisible,
    hasAssignedPlan: input.hasAssignedPlan,
    assignedPlanName: input.assignedPlanName,
    priority,
    activity,
    recovery,
    retentionSignals,
    progression,
    suggestedActions,
    privacyNote:
      'Nutrition journals are private by default and excluded from this review assistant.',
  };
}

function buildCohortDaily(
  clients: ReviewClientInput[],
  windowStart: string,
  windowEnd: string,
  windowDays: ReviewWindowDays,
  nowMs: number,
): CoachReviewDailyPoint[] {
  const byDay = new Map<string, { trainees: Set<string>; sets: number; checkIns: number }>();
  for (let i = 0; i < windowDays; i += 1) {
    const date = addDays(windowStart, i);
    byDay.set(date, { trainees: new Set(), sets: 0, checkIns: 0 });
  }

  for (const client of clients) {
    const assignedMs = parseMs(client.assignedAt);
    for (const set of client.sets) {
      const startMs = parseMs(set.startedAt) ?? parseMs(set.endedAt);
      const endMs = parseMs(set.endedAt);
      if (startMs === null || endMs === null || endMs > nowMs) continue;
      if (assignedMs !== null && startMs < assignedMs) continue;
      const day = studioToday(new Date(endMs));
      const bucket = byDay.get(day);
      if (!bucket) continue;
      bucket.sets += 1;
      const eff = effectiveWorkoutSet(set);
      if (eff.reps > 0 || eff.holdMs > 0) bucket.trainees.add(client.userId);
    }
    for (const session of client.loggedSessions ?? []) {
      const bucket = byDay.get(session.date);
      if (!bucket) continue;
      if (session.date <= windowEnd) bucket.trainees.add(client.userId);
    }
    const dedupedCheckIns = dedupeCheckInsByStudioDay(
      client.checkIns.filter((entry) => {
        const ms = parseMs(entry.createdAt);
        if (ms === null || ms > nowMs) return false;
        if (assignedMs !== null && ms < assignedMs) return false;
        return true;
      }),
    );
    for (const entry of dedupedCheckIns) {
      const day = studioToday(new Date(entry.createdAt));
      const bucket = byDay.get(day);
      if (bucket) bucket.checkIns += 1;
    }
  }

  return Array.from({ length: windowDays }, (_, i) => {
    const date = addDays(windowStart, i);
    const bucket = byDay.get(date)!;
    return {
      date,
      activeTrainees: bucket.trainees.size,
      sets: bucket.sets,
      checkIns: bucket.checkIns,
    };
  });
}

/**
 * Aggregates per-trainee reviews into a studio/coach weekly review summary.
 */
export function buildCoachReview(
  clients: ReviewClientInput[],
  options: {
    windowDays?: ReviewWindowDays;
    now?: Date;
    studioWide?: boolean;
    customExercises?: ExerciseDefinition[];
  } = {},
): CoachReviewSummary {
  const windowDays = options.windowDays ?? 7;
  const now = options.now ?? new Date();
  const windowEnd = studioToday(now);
  const windowStart = addDays(windowEnd, -(windowDays - 1));
  const previousWindowEnd = addDays(windowStart, -1);
  const previousWindowStart = addDays(previousWindowEnd, -(windowDays - 1));

  const priorityRank: Record<ReviewPriority, number> = {
    'needs-attention': 3,
    watch: 2,
    new: 1,
    steady: 0,
  };

  const trainees = clients
    .map((client) =>
      buildClientReview(client, {
        windowDays,
        now,
        customExercises: options.customExercises,
      }),
    )
    .sort(
      (a, b) =>
        priorityRank[b.priority] - priorityRank[a.priority] ||
        b.retentionSignals.length - a.retentionSignals.length ||
        a.name.localeCompare(b.name),
    );

  const cohort: CoachReviewCohort = {
    totalTrainees: trainees.length,
    needsAttention: trainees.filter((t) => t.priority === 'needs-attention').length,
    watch: trainees.filter((t) => t.priority === 'watch').length,
    steady: trainees.filter((t) => t.priority === 'steady').length,
    newTrainees: trainees.filter((t) => t.priority === 'new').length,
    withoutPlan: trainees.filter((t) => !t.hasAssignedPlan).length,
    activeTrainees: trainees.filter((t) => t.activity.currentActiveDays > 0).length,
    totalSets: trainees.reduce((sum, t) => sum + t.activity.currentSets, 0),
    priorTotalSets: trainees.reduce((sum, t) => sum + t.activity.priorSets, 0),
    totalCheckIns: trainees.reduce((sum, t) => sum + t.recovery.checkInCount, 0),
    flaggedTrainees: trainees.filter((t) => t.recovery.flaggedCount > 0).length,
    daily: buildCohortDaily(clients, windowStart, windowEnd, windowDays, now.getTime()),
  };

  return {
    windowDays,
    windowStart,
    windowEnd,
    previousWindowStart,
    previousWindowEnd,
    generatedAt: now.toISOString(),
    studioWide: Boolean(options.studioWide),
    cohort,
    trainees,
  };
}

/**
 * Builds the coach review directly from server-authorized `WorkspaceData` (for `/demo`
 * or immediate client rendering before live refresh).
 */
export function buildWorkspaceReview(
  data: WorkspaceData,
  options: { windowDays?: ReviewWindowDays; now?: Date } = {},
): CoachReviewSummary {
  const studioWide = Boolean(data.permissions?.admin ?? data.demo);
  const planById = new Map<string, Plan>();
  for (const plan of data.plans) planById.set(plan.id, plan);

  const clients: ReviewClientInput[] = data.clients.map((person: ClientView) => {
    const assignment = data.assignments.find((a) => a.userId === person.id);
    const plan = assignment ? (planById.get(assignment.planId) ?? null) : null;
    const assignedAt = studioWide ? null : (person.assignedAt ?? person.joinedAt);
    return {
      userId: person.id,
      name: person.name,
      assignedAt,
      joinedAt: person.joinedAt,
      hasAssignedPlan: Boolean(plan),
      assignedPlanName: plan?.name ?? null,
      sets: data.workoutSets.filter((set) => set.userId === person.id),
      checkIns: data.checkIns.filter((entry) => entry.userId === person.id),
      lastTrainingAt: person.lastTrainingAt ?? null,
    };
  });

  return buildCoachReview(clients, {
    windowDays: options.windowDays ?? 7,
    now: options.now,
    studioWide,
    customExercises: data.customExercises,
  });
}

/**
 * Strips all direct and indirect identifiers before any optional external AI call.
 * Custom exercise names are replaced with "Custom exercise" so user-entered labels cannot leak PII.
 */
export function buildDeidentifiedDraftPayload(
  review: ClientReview,
  options: { windowDays: ReviewWindowDays; focus: ReviewFocus },
): DeidentifiedReviewPayload {
  return {
    schemaVersion: 'v1',
    roleLabel: 'Member',
    windowDays: options.windowDays,
    focus: options.focus,
    hasAssignedPlan: review.hasAssignedPlan,
    activity: {
      currentActiveDays: review.activity.currentActiveDays,
      priorActiveDays: review.activity.priorActiveDays,
      currentSets: review.activity.currentSets,
      priorSets: review.activity.priorSets,
      currentCompletedSets: review.activity.currentCompletedSets,
      priorCompletedSets: review.activity.priorCompletedSets,
      currentLoggedSessions: review.activity.currentLoggedSessions,
      priorLoggedSessions: review.activity.priorLoggedSessions,
      currentActiveMinutes: review.activity.currentActiveMinutes,
      priorActiveMinutes: review.activity.priorActiveMinutes,
      daysSinceLastLog: review.activity.daysSinceLastLog,
    },
    recovery: {
      checkInCount: review.recovery.checkInCount,
      flaggedCount: review.recovery.flaggedCount,
      avgEnergy: review.recovery.avgEnergy,
      avgSoreness: review.recovery.avgSoreness,
      avgSleepHours: review.recovery.avgSleepHours,
    },
    retentionCodes: review.retentionSignals.map((signal) => signal.code),
    progression: review.progression.slice(0, 6).map((item) => ({
      exerciseName: item.isCustom ? 'Custom exercise' : item.exerciseName,
      targetUnit: item.targetUnit,
      measurementSource: item.measurementSource,
      trend: item.trend,
      currentSets: item.currentSets,
      priorSets: item.priorSets,
      deltaLabel: item.deltaLabel,
    })),
  };
}

/**
 * Defense-in-depth leak scanner executed before any optional external AI request.
 * Throws if an email, phone-like sequence, ISO timestamp, or known identifier slips into the payload.
 */
export function assertDeidentifiedPayload(
  payload: DeidentifiedReviewPayload,
  forbiddenTokens: string[] = [],
): void {
  const serialized = JSON.stringify(payload);
  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(serialized)) {
    throw new Error('Deidentification check failed: email address detected.');
  }
  if (/(?:\+?\d[\d\s\-()]{8,}\d)/.test(serialized)) {
    throw new Error('Deidentification check failed: phone-like number detected.');
  }
  if (/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(serialized)) {
    throw new Error('Deidentification check failed: exact timestamp detected.');
  }
  const lower = serialized.toLowerCase();
  for (const raw of forbiddenTokens) {
    const token = raw.trim().toLowerCase();
    if (token.length >= 3 && lower.includes(token)) {
      throw new Error('Deidentification check failed: identifiable token detected.');
    }
  }
}

export const STANDARD_DRAFT_CAVEATS = [
  'Draft only — nothing is sent to the trainee or assigned automatically.',
  'Absence of a logged workout or check-in does not prove a missed session.',
  'Automatic camera counts remain beta; coaching review is required before adjusting loads.',
  'Nutrition journals are private by default and excluded from this draft.',
];

/**
 * Generates a deterministic, local, evidence-based draft without any external AI call.
 */
export function buildDeterministicDraft(
  review: ClientReview,
  options: { windowDays?: ReviewWindowDays; focus?: ReviewFocus; now?: Date } = {},
): CoachReviewDraft {
  const windowDays = options.windowDays ?? 7;
  const focus = options.focus ?? 'weekly';
  const now = options.now ?? new Date();

  const observations: string[] = [];
  observations.push(
    `Logged ${review.activity.currentActiveDays} active days and ${review.activity.currentSets} sets (${review.activity.currentCompletedSets} completed) in the last ${windowDays} days vs ${review.activity.priorSets} sets in the prior ${windowDays} days.`,
  );
  if (review.recovery.checkInCount > 0) {
    const energy =
      review.recovery.avgEnergy !== null ? `${review.recovery.avgEnergy}/5` : 'not reported';
    const soreness =
      review.recovery.avgSoreness !== null ? `${review.recovery.avgSoreness}/5` : 'not reported';
    const sleep =
      review.recovery.avgSleepHours !== null
        ? `${review.recovery.avgSleepHours} h`
        : 'not reported';
    observations.push(
      `Check-ins (${review.recovery.checkInCount}): avg energy ${energy}, avg soreness ${soreness}, avg sleep ${sleep}${review.recovery.flaggedCount ? ` (${review.recovery.flaggedCount} flagged)` : ''}.`,
    );
  } else {
    observations.push(`No self-reported check-ins were logged in the last ${windowDays} days.`);
  }
  for (const signal of review.retentionSignals.slice(0, 3)) {
    observations.push(`${signal.title}: ${signal.evidence}`);
  }
  const topProgression = review.progression
    .filter((p) => p.trend !== 'insufficient-data')
    .slice(0, 2);
  for (const item of topProgression) {
    observations.push(`${item.exerciseName} (${item.ruleVersion}): ${item.deltaLabel}.`);
  }

  const nextSteps = review.suggestedActions.length
    ? review.suggestedActions.slice(0, 4).map((action) => `${action.title} — ${action.rationale}`)
    : [
        'Keep the current plan steady and confirm how energy feels at the next check-in.',
        'Ask which movements felt strongest or most challenging this week.',
      ];

  let summary: string;
  if (review.priority === 'needs-attention') {
    summary = `Priority review for the last ${windowDays} days: ${review.retentionSignals
      .filter((s) => s.severity === 'high')
      .map((s) => s.title.toLowerCase())
      .join(' and ')}. Confirm context directly before adjusting training.`;
  } else if (review.priority === 'watch') {
    summary = `Light check-in recommended for the last ${windowDays} days: ${review.retentionSignals
      .map((s) => s.title.toLowerCase())
      .join(', ')}.`;
  } else if (review.priority === 'new') {
    summary = `Early onboarding window (${review.daysVisible} days visible). Focus on welcoming check-ins and baseline logging rather than trend alerts.`;
  } else {
    summary = `Steady ${windowDays}-day rhythm with ${review.activity.currentActiveDays} active days logged and ${review.activity.currentSets} sets recorded.`;
  }

  const opening =
    focus === 'recovery'
      ? `Hi ${review.name} — checking in on how your body is recovering this week.`
      : focus === 'progression'
        ? `Hi ${review.name} — quick look at how your exercises progressed over the last ${windowDays} days.`
        : focus === 'retention'
          ? `Hi ${review.name} — just checking in to see how your schedule felt over the last ${windowDays} days.`
          : `Hi ${review.name} — here is a quick summary of your last ${windowDays} days.`;

  const middle =
    review.priority === 'needs-attention'
      ? 'I noticed a couple of signals in your recent logs that made me want to check in first. No assumptions at all — let me know how energy, soreness, and your schedule have been so we can adapt together if needed.'
      : topProgression.length
        ? `You logged ${review.activity.currentActiveDays} active days (${review.activity.currentCompletedSets} completed sets), and ${topProgression[0].exerciseName} showed ${topProgression[0].deltaLabel.toLowerCase()}.`
        : `You logged ${review.activity.currentActiveDays} active days and ${review.activity.currentSets} saved sets. Let me know which sessions felt best and if anything needs adjusting.`;

  const closing =
    'Reply whenever works for you — we will keep any plan changes manual and agreed together.';

  return {
    source: 'deterministic',
    focus,
    windowDays,
    summary,
    observations: observations.slice(0, 6),
    suggestedReply: `${opening} ${middle} ${closing}`,
    nextSteps,
    caveats: [...STANDARD_DRAFT_CAVEATS],
    autoAssign: false,
    requiresCoachReview: true,
    deidentified: false,
    generatedAt: now.toISOString(),
  };
}

/**
 * Normalizes and validates an external AI JSON draft response.
 */
export function normalizeAiDraftResponse(
  raw: unknown,
  options: { windowDays: ReviewWindowDays; focus: ReviewFocus; now?: Date },
): CoachReviewDraft {
  const parsed = aiDraftOutputSchema.parse(raw);
  return {
    source: 'ai-draft',
    focus: options.focus,
    windowDays: options.windowDays,
    summary: parsed.summary,
    observations: parsed.observations,
    suggestedReply: parsed.suggestedReply,
    nextSteps: parsed.nextSteps,
    caveats: [
      'AI-generated from deidentified aggregate metrics only — coach review required.',
      ...STANDARD_DRAFT_CAVEATS,
    ],
    autoAssign: false,
    requiresCoachReview: true,
    deidentified: true,
    generatedAt: (options.now ?? new Date()).toISOString(),
  };
}
