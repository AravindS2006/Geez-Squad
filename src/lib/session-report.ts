/**
 * Coach session report and trainee weekly report, built from saved workout sets.
 *
 * Pure: the API routes load authorized rows and pass them in, so every number here is
 * unit tested. Calories are an estimate from activity time, a MET value per movement
 * group and the trainee's latest check-in bodyweight (or an assumed 65 kg), and are
 * always labeled as an estimate. Form and range figures come from the camera's beta
 * measurements and estimate visible movement only.
 */
import { exerciseDefinition, type ExerciseDefinition } from './exercise-library';
import { GROUP_MET } from './calorie-math';
import { logbookSummary, type LogbookSummary, type LoggedExercise } from './coach-logbook';
import { getExerciseProfile } from './exercise-profiles';
import { isAutomaticExercise } from './exercise-library';
import { correctivePlan, ISSUE_LABEL, type CorrectivePlan, type Weakness } from './corrective-plan';

export type ReportSet = {
  exercise: string;
  setNumber: number;
  target: number;
  reps: number;
  holdMs: number;
  activeMs: number;
  formScore: number | null;
  qualityScore: number | null;
  rangeDegrees: number | null;
  repSeconds: number | null;
  rejectedReps: number;
  completed: boolean;
  targetUnit?: 'reps' | 'seconds';
  loadKg?: number | null;
  arms?: { left: { reps: number }; right: { reps: number } } | null;
  classId?: string | null;
  startedAt: string;
  endedAt: string;
  correction?: { reps: number; holdMs: number } | null;
};

export type ReportCheckIn = {
  energy: number;
  soreness: number;
  sleepHours: number | null;
  bodyweightKg: number | null;
  createdAt: string;
};

export type ExerciseSummary = {
  exercise: string;
  name: string;
  group: string;
  unit: 'reps' | 'seconds';
  sets: number;
  completedSets: number;
  amount: number;
  target: number;
  completion: number;
  formScore: number | null;
  qualityScore: number | null;
  rangeDegrees: number | null;
  rangeShare: number | null;
  repSeconds: number | null;
  rejectedReps: number;
  activeSeconds: number;
  loadKg: number | null;
  asymmetry: number | null;
};

export type Calories = { kcal: number; bodyweightKg: number; basis: 'check-in' | 'assumed' };

export type ProgressDelta = {
  previousAt: string;
  amountDelta: number;
  formDelta: number | null;
  qualityDelta: number | null;
  completionDelta: number;
};

export type SessionReport = {
  version: 1;
  title: string;
  coachName: string;
  trainee: { id: string; name: string };
  startedAt: string | null;
  endedAt: string | null;
  durationMinutes: number;
  activeMinutes: number;
  totals: {
    sets: number;
    completedSets: number;
    reps: number;
    holdSeconds: number;
    rejectedReps: number;
  };
  calories: Calories;
  scores: { overall: number; form: number | null; quality: number | null; completion: number };
  grade: 'Outstanding' | 'Strong' | 'Solid' | 'Building';
  headline: string;
  exercises: ExerciseSummary[];
  strengths: string[];
  weaknesses: Weakness[];
  progress: ProgressDelta | null;
  readiness: { energy: number; soreness: number; sleepHours: number | null } | null;
  corrective: CorrectivePlan;
};

const MET = GROUP_MET;
export const ASSUMED_BODYWEIGHT_KG = 65;

const round = (n: number, digits = 0) => {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
};
const mean = (values: (number | null | undefined)[]) => {
  const list = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  return list.length ? list.reduce((a, b) => a + b, 0) / list.length : null;
};
const roundOrNull = (n: number | null, digits = 0) => (n === null ? null : round(n, digits));
const effectiveReps = (s: ReportSet) => s.correction?.reps ?? s.reps;
const effectiveHoldMs = (s: ReportSet) => s.correction?.holdMs ?? s.holdMs;
const unitOf = (s: ReportSet, def: ExerciseDefinition) => s.targetUnit ?? def.targetUnit;

export function estimateCalories(
  sets: ReportSet[],
  bodyweightKg: number | null | undefined,
  custom: ExerciseDefinition[] = [],
): Calories {
  const weight =
    bodyweightKg && bodyweightKg >= 25 && bodyweightKg <= 300
      ? bodyweightKg
      : ASSUMED_BODYWEIGHT_KG;
  const kcal = sets.reduce((total, s) => {
    const group = exerciseDefinition(s.exercise, custom).group;
    const met = MET[group] ?? 4;
    const minutes = Math.max(0, s.activeMs) / 60000;
    return total + (met * 3.5 * weight * minutes) / 200;
  }, 0);
  return {
    kcal: Math.round(kcal),
    bodyweightKg: weight,
    basis: bodyweightKg && weight === bodyweightKg ? 'check-in' : 'assumed',
  };
}

export function summarizeExercises(
  sets: ReportSet[],
  custom: ExerciseDefinition[] = [],
): ExerciseSummary[] {
  const groups = new Map<string, ReportSet[]>();
  for (const s of sets) groups.set(s.exercise, [...(groups.get(s.exercise) ?? []), s]);
  return [...groups.entries()].map(([exercise, rows]) => {
    const def = exerciseDefinition(exercise, custom);
    const unit = unitOf(rows[0], def);
    const amount = rows.reduce(
      (t, s) => t + (unit === 'seconds' ? Math.floor(effectiveHoldMs(s) / 1000) : effectiveReps(s)),
      0,
    );
    const target = rows.reduce((t, s) => t + Math.max(0, s.target), 0);
    const rangeDegrees = mean(rows.map((s) => s.rangeDegrees));
    let rangeShare: number | null = null;
    if (rangeDegrees !== null && isAutomaticExercise(exercise)) {
      const p = getExerciseProfile(exercise);
      const span = Math.abs(p.topAngle - p.bottomAngle);
      if (span > 0) rangeShare = Math.min(1.2, rangeDegrees / span);
    }
    const left = rows.reduce((t, s) => t + (s.arms?.left.reps ?? 0), 0);
    const right = rows.reduce((t, s) => t + (s.arms?.right.reps ?? 0), 0);
    const asymmetry = left + right >= 6 ? Math.abs(left - right) / Math.max(left, right) : null;
    const loads = rows.map((s) => s.loadKg).filter((v): v is number => typeof v === 'number');
    return {
      exercise,
      name: def.name,
      group: def.group,
      unit,
      sets: rows.length,
      completedSets: rows.filter((s) => s.completed).length,
      amount,
      target,
      completion:
        target > 0 ? Math.min(1, amount / target) : rows.every((s) => s.completed) ? 1 : 0,
      formScore: roundOrNull(mean(rows.map((s) => s.formScore))),
      qualityScore: roundOrNull(mean(rows.map((s) => s.qualityScore))),
      rangeDegrees: rangeDegrees === null ? null : round(rangeDegrees),
      rangeShare: rangeShare === null ? null : round(rangeShare, 2),
      repSeconds: (() => {
        const v = mean(rows.map((s) => s.repSeconds));
        return v === null ? null : round(v, 1);
      })(),
      rejectedReps: rows.reduce((t, s) => t + (s.rejectedReps || 0), 0),
      activeSeconds: Math.round(rows.reduce((t, s) => t + Math.max(0, s.activeMs), 0) / 1000),
      loadKg: loads.length ? Math.max(...loads) : null,
      asymmetry: asymmetry === null ? null : round(asymmetry, 2),
    };
  });
}

/** Weaknesses ranked by severity; thresholds favour encouragement over precision. */
export function findWeaknesses(exercises: ExerciseSummary[]): Weakness[] {
  const out: Weakness[] = [];
  for (const e of exercises) {
    if (e.completion < 0.6)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'endurance',
        detail: `Finished ${Math.round(e.completion * 100)}% of the planned ${e.unit === 'seconds' ? 'hold time' : 'reps'}.`,
        severity: 3,
      });
    else if (e.completion < 0.85)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'endurance',
        detail: `Faded towards the end: ${Math.round(e.completion * 100)}% of target.`,
        severity: 2,
      });
    if (e.rangeShare !== null && e.rangeShare < 0.85)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'range',
        detail: `Averaged about ${Math.round(e.rangeShare * 100)}% of the full range of motion.`,
        severity: e.rangeShare < 0.7 ? 3 : 2,
      });
    if (e.formScore !== null && e.formScore < 75)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'form',
        detail: `Form estimate ${e.formScore}%: alignment drifted during reps.`,
        severity: e.formScore < 60 ? 3 : 2,
      });
    if (e.unit === 'reps' && e.repSeconds !== null && e.repSeconds > 0 && e.repSeconds < 1.2)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'tempo',
        detail: `Reps averaged ${e.repSeconds}s: slow down for control.`,
        severity: 1,
      });
    if (e.asymmetry !== null && e.asymmetry >= 0.2)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'asymmetry',
        detail: `One side did ${Math.round(e.asymmetry * 100)}% fewer reps than the other.`,
        severity: 2,
      });
    if (e.rejectedReps >= 3 && e.rejectedReps / Math.max(1, e.amount + e.rejectedReps) >= 0.25)
      out.push({
        exercise: e.exercise,
        name: e.name,
        issue: 'rejected',
        detail: `${e.rejectedReps} attempts fell short of the counted range.`,
        severity: 2,
      });
  }
  return out.sort((a, b) => b.severity - a.severity).slice(0, 6);
}

export function findStrengths(exercises: ExerciseSummary[]): string[] {
  const out: string[] = [];
  for (const e of exercises) {
    if (e.completion >= 1 && e.sets >= 2)
      out.push(`${e.name}: every planned ${e.unit === 'seconds' ? 'second' : 'rep'} completed.`);
    if (e.formScore !== null && e.formScore >= 85)
      out.push(`${e.name}: excellent form (${e.formScore}%).`);
    if (e.rangeShare !== null && e.rangeShare >= 0.95) out.push(`${e.name}: full range of motion.`);
    if (e.asymmetry !== null && e.asymmetry < 0.08) out.push(`${e.name}: balanced left and right.`);
  }
  return [...new Set(out)].slice(0, 5);
}

function overallScore(form: number | null, quality: number | null, completion: number) {
  const parts: [number, number][] = [[completion * 100, 0.45]];
  if (form !== null) parts.push([form, 0.3]);
  if (quality !== null) parts.push([quality, 0.25]);
  const weight = parts.reduce((t, [, w]) => t + w, 0);
  return Math.round(parts.reduce((t, [v, w]) => t + v * w, 0) / weight);
}

const gradeOf = (score: number): SessionReport['grade'] =>
  score >= 90 ? 'Outstanding' : score >= 75 ? 'Strong' : score >= 60 ? 'Solid' : 'Building';

const HEADLINES: Record<SessionReport['grade'], string> = {
  Outstanding: 'An outstanding session. Keep this momentum going!',
  Strong: 'A strong session with clear progress.',
  Solid: 'A solid session. A few focus points will unlock the next level.',
  Building: 'A building session. Every rep counted, and the plan below will help.',
};

function aggregate(sets: ReportSet[], custom: ExerciseDefinition[]) {
  const exercises = summarizeExercises(sets, custom);
  const amount = exercises.reduce((t, e) => t + e.amount, 0);
  const target = exercises.reduce((t, e) => t + e.target, 0);
  return {
    exercises,
    amount,
    completion: target > 0 ? Math.min(1, amount / target) : sets.length ? 1 : 0,
    form: (() => {
      const v = mean(sets.map((s) => s.formScore));
      return v === null ? null : Math.round(v);
    })(),
    quality: (() => {
      const v = mean(sets.map((s) => s.qualityScore));
      return v === null ? null : Math.round(v);
    })(),
  };
}

export function buildSessionReport(input: {
  title: string;
  coachName: string;
  trainee: { id: string; name: string };
  startedAt?: string | null;
  endedAt?: string | null;
  sets: ReportSet[];
  previousSets?: ReportSet[];
  checkIn?: ReportCheckIn | null;
  customExercises?: ExerciseDefinition[];
}): SessionReport {
  const custom = input.customExercises ?? [];
  const sets = [...input.sets].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const current = aggregate(sets, custom);
  const reps = sets
    .filter((s) => unitOf(s, exerciseDefinition(s.exercise, custom)) === 'reps')
    .reduce((t, s) => t + effectiveReps(s), 0);
  const holdSeconds = sets
    .filter((s) => unitOf(s, exerciseDefinition(s.exercise, custom)) === 'seconds')
    .reduce((t, s) => t + Math.floor(effectiveHoldMs(s) / 1000), 0);
  const activeMinutes = round(sets.reduce((t, s) => t + Math.max(0, s.activeMs), 0) / 60000, 1);
  const first = sets[0]?.startedAt ?? input.startedAt ?? null;
  const last = sets.at(-1)?.endedAt ?? input.endedAt ?? null;
  const startedAt = input.startedAt ?? first;
  const endedAt = input.endedAt ?? last;
  const durationMinutes =
    startedAt && endedAt
      ? Math.max(activeMinutes, round((Date.parse(endedAt) - Date.parse(startedAt)) / 60000))
      : activeMinutes;
  const weaknesses = findWeaknesses(current.exercises);
  const overall = sets.length ? overallScore(current.form, current.quality, current.completion) : 0;
  const grade = gradeOf(overall);
  let progress: ProgressDelta | null = null;
  const previous = (input.previousSets ?? []).filter((s) =>
    current.exercises.some((e) => e.exercise === s.exercise),
  );
  if (previous.length) {
    // Compare like with like: only exercises done in both sessions.
    const shared = new Set(previous.map((s) => s.exercise));
    const now = aggregate(
      sets.filter((s) => shared.has(s.exercise)),
      custom,
    );
    const before = aggregate(previous, custom);
    const latest = previous.reduce((a, b) => (a.endedAt > b.endedAt ? a : b));
    progress = {
      previousAt: latest.endedAt,
      amountDelta: now.amount - before.amount,
      formDelta: now.form !== null && before.form !== null ? now.form - before.form : null,
      qualityDelta:
        now.quality !== null && before.quality !== null ? now.quality - before.quality : null,
      completionDelta: Math.round((now.completion - before.completion) * 100),
    };
  }
  const checkIn = input.checkIn ?? null;
  return {
    version: 1,
    title: input.title,
    coachName: input.coachName,
    trainee: input.trainee,
    startedAt,
    endedAt,
    durationMinutes: Math.round(durationMinutes),
    activeMinutes,
    totals: {
      sets: sets.length,
      completedSets: sets.filter((s) => s.completed).length,
      reps,
      holdSeconds,
      rejectedReps: sets.reduce((t, s) => t + (s.rejectedReps || 0), 0),
    },
    calories: estimateCalories(sets, checkIn?.bodyweightKg, custom),
    scores: {
      overall,
      form: current.form,
      quality: current.quality,
      completion: Math.round(current.completion * 100),
    },
    grade,
    headline: sets.length ? HEADLINES[grade] : 'No sets were saved for this session yet.',
    exercises: current.exercises,
    strengths: findStrengths(current.exercises),
    weaknesses,
    progress,
    readiness: checkIn
      ? { energy: checkIn.energy, soreness: checkIn.soreness, sleepHours: checkIn.sleepHours }
      : null,
    corrective: correctivePlan(weaknesses, 'Corrective'),
  };
}

export type WeeklyReport = {
  version: 1;
  trainee: { id: string; name: string };
  weekStart: string;
  weekEnd: string;
  thisWeek: WeekStats;
  lastWeek: WeekStats;
  consistency: { activeDays: number; streakDays: number };
  improvements: string[];
  weaknesses: Weakness[];
  exercises: (ExerciseSummary & { previous: ExerciseSummary | null })[];
  corrective: CorrectivePlan;
  headline: string;
  checkIns: {
    count: number;
    energy: number | null;
    soreness: number | null;
    sleepHours: number | null;
  };
  /** Sessions the coach logged in the coach logbook (studio and online), or null without any. */
  logbook: (LogbookSummary & { lastWeekSessions: number }) | null;
  /** The food journal entries this reader may see, or null without any. */
  nutrition: WeekNutrition | null;
};

/** A coach-logged session as the weekly report reads it. */
export type ReportLogbookSession = {
  date: string;
  mode: string;
  minutes: number | null;
  bodyweightKg: number | null;
  exercises: LoggedExercise[];
};
/** A food journal entry as the weekly report reads it. */
export type ReportMeal = {
  date: string;
  meal: string;
  calories: number | null;
  protein: number | null;
  byCoach: boolean;
};
export type WeekNutrition = {
  /** Days with at least one food entry. */
  daysLogged: number;
  /** Average per logged day, from entries that have the value. */
  avgKcal: number | null;
  avgProtein: number | null;
  targetKcal: number | null;
  targetProtein: number | null;
  /** Entries the coach logged for the trainee. */
  coachLogged: number;
  insights: string[];
};

/**
 * The week's food picture: average energy and protein per logged day against the targets (or,
 * without a protein target, 1.6 g per kg of body weight), in plain sentences. Estimates.
 */
export function weekNutrition(
  meals: ReportMeal[],
  target: { calories: number | null; protein: number | null } | null,
  bodyweightKg: number | null,
): WeekNutrition | null {
  const food = meals.filter((meal) => meal.meal !== 'Water');
  if (!food.length) return null;
  const days = new Map<
    string,
    { kcal: number; kcalKnown: boolean; protein: number; proteinKnown: boolean }
  >();
  for (const meal of food) {
    const day = days.get(meal.date) ?? {
      kcal: 0,
      kcalKnown: false,
      protein: 0,
      proteinKnown: false,
    };
    if (meal.calories !== null) {
      day.kcal += meal.calories;
      day.kcalKnown = true;
    }
    if (meal.protein !== null) {
      day.protein += meal.protein;
      day.proteinKnown = true;
    }
    days.set(meal.date, day);
  }
  const list = [...days.values()];
  const kcalDays = list.filter((day) => day.kcalKnown);
  const proteinDays = list.filter((day) => day.proteinKnown);
  const avgKcal = kcalDays.length
    ? Math.round(kcalDays.reduce((sum, day) => sum + day.kcal, 0) / kcalDays.length)
    : null;
  const avgProtein = proteinDays.length
    ? Math.round(proteinDays.reduce((sum, day) => sum + day.protein, 0) / proteinDays.length)
    : null;
  const targetKcal = target?.calories ?? null;
  const targetProtein = target?.protein ?? (bodyweightKg ? Math.round(bodyweightKg * 1.6) : null);
  const insights: string[] = [];
  if (avgKcal !== null && targetKcal) {
    const gap = avgKcal - targetKcal;
    if (Math.abs(gap) <= targetKcal * 0.1)
      insights.push('Calories were close to target on logged days.');
    else
      insights.push(
        `About ${Math.abs(Math.round(gap / 10) * 10)} kcal a day ${gap > 0 ? 'over' : 'under'} the ${targetKcal} kcal target.`,
      );
  }
  if (avgProtein !== null && targetProtein) {
    if (avgProtein < targetProtein * 0.85)
      insights.push(
        `Protein averaged ${avgProtein} g, about ${targetProtein - avgProtein} g short of ${targetProtein} g. Eggs, paneer, dal, chicken or whey close the gap.`,
      );
    else insights.push(`Protein averaged ${avgProtein} g a day, on track for ${targetProtein} g.`);
  }
  if (days.size < 4)
    insights.push(`Food logged on ${days.size} of 7 days; more days give a truer picture.`);
  return {
    daysLogged: days.size,
    avgKcal,
    avgProtein,
    targetKcal,
    targetProtein,
    coachLogged: food.filter((meal) => meal.byCoach).length,
    insights,
  };
}

export type WeekStats = {
  sessions: number;
  sets: number;
  reps: number;
  holdSeconds: number;
  activeMinutes: number;
  kcal: number;
  form: number | null;
  quality: number | null;
  completion: number;
};

const DAY = 86400000;

/** Local calendar day key (YYYY-MM-DD) of an instant in a time zone. */
export function dayKey(at: string | number | Date, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(at));
}

function weekStats(
  sets: ReportSet[],
  bodyweight: number | null,
  timeZone: string,
  custom: ExerciseDefinition[],
): WeekStats {
  const agg = aggregate(sets, custom);
  const sessions = new Set(sets.map((s) => s.classId ?? `solo:${dayKey(s.startedAt, timeZone)}`));
  return {
    sessions: sessions.size,
    sets: sets.length,
    reps: sets
      .filter((s) => unitOf(s, exerciseDefinition(s.exercise, custom)) === 'reps')
      .reduce((t, s) => t + effectiveReps(s), 0),
    holdSeconds: sets
      .filter((s) => unitOf(s, exerciseDefinition(s.exercise, custom)) === 'seconds')
      .reduce((t, s) => t + Math.floor(effectiveHoldMs(s) / 1000), 0),
    activeMinutes: round(sets.reduce((t, s) => t + Math.max(0, s.activeMs), 0) / 60000, 1),
    kcal: estimateCalories(sets, bodyweight, custom).kcal,
    form: agg.form,
    quality: agg.quality,
    completion: Math.round(agg.completion * 100),
  };
}

/**
 * Weekly report for the seven local days ending on `now` versus the seven days before.
 * `sets` may hold anything from the last 14+ days; older rows are ignored.
 */
export function buildWeeklyReport(input: {
  trainee: { id: string; name: string };
  sets: ReportSet[];
  checkIns?: ReportCheckIn[];
  now: Date;
  timeZone: string;
  customExercises?: ExerciseDefinition[];
  /** Coach logbook sessions in the last 14 days. */
  logbook?: ReportLogbookSession[];
  /** Food journal entries in the last 7 days that the reader may see. */
  meals?: ReportMeal[];
  nutritionTarget?: { calories: number | null; protein: number | null } | null;
}): WeeklyReport {
  const custom = input.customExercises ?? [];
  const tz = input.timeZone;
  const end = input.now.getTime();
  const weekStartAt = end - 7 * DAY;
  const lastStartAt = end - 14 * DAY;
  const inRange = (s: ReportSet, from: number, to: number) => {
    const at = Date.parse(s.startedAt);
    return at > from && at <= to;
  };
  const thisSets = input.sets.filter((s) => inRange(s, weekStartAt, end));
  const lastSets = input.sets.filter((s) => inRange(s, lastStartAt, weekStartAt));
  const checkIns = (input.checkIns ?? []).filter((c) => Date.parse(c.createdAt) > weekStartAt);
  const bodyweight =
    [...(input.checkIns ?? [])]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .find((c) => c.bodyweightKg)?.bodyweightKg ?? null;
  const thisWeek = weekStats(thisSets, bodyweight, tz, custom);
  const lastWeek = weekStats(lastSets, bodyweight, tz, custom);
  const current = summarizeExercises(thisSets, custom);
  const before = summarizeExercises(lastSets, custom);
  const exercises = current.map((e) => ({
    ...e,
    previous: before.find((b) => b.exercise === e.exercise) ?? null,
  }));
  const improvements: string[] = [];
  for (const e of exercises) {
    if (!e.previous) continue;
    if (
      e.formScore !== null &&
      e.previous.formScore !== null &&
      e.formScore - e.previous.formScore >= 5
    )
      improvements.push(`${e.name}: form up ${e.formScore - e.previous.formScore} points.`);
    if (e.amount > e.previous.amount)
      improvements.push(
        `${e.name}: ${e.amount - e.previous.amount} more ${e.unit === 'seconds' ? 'seconds' : 'reps'} than last week.`,
      );
    if (
      e.rangeShare !== null &&
      e.previous.rangeShare !== null &&
      e.rangeShare - e.previous.rangeShare >= 0.05
    )
      improvements.push(`${e.name}: deeper range of motion.`);
  }
  if (thisWeek.sessions > lastWeek.sessions)
    improvements.unshift(
      `${thisWeek.sessions - lastWeek.sessions} more session${thisWeek.sessions - lastWeek.sessions === 1 ? '' : 's'} than last week.`,
    );
  const weekStart = dayKey(weekStartAt + DAY, tz);
  const weekEnd = dayKey(end, tz);
  const lastWeekStart = dayKey(lastStartAt + DAY, tz);
  const logged = input.logbook ?? [];
  const thisLogged = logged.filter((row) => row.date >= weekStart && row.date <= weekEnd);
  const lastLogged = logged.filter((row) => row.date >= lastWeekStart && row.date < weekStart);
  const logbook = thisLogged.length
    ? { ...logbookSummary(thisLogged, bodyweight), lastWeekSessions: lastLogged.length }
    : null;
  if (logbook && logbook.sessions > lastLogged.length)
    improvements.push(
      `${logbook.sessions - lastLogged.length} more coached session${logbook.sessions - lastLogged.length === 1 ? '' : 's'} than last week.`,
    );
  const latestWeight = logged.find((row) => row.bodyweightKg)?.bodyweightKg ?? bodyweight;
  const nutrition = weekNutrition(
    (input.meals ?? []).filter((meal) => meal.date >= weekStart && meal.date <= weekEnd),
    input.nutritionTarget ?? null,
    latestWeight,
  );
  const activeDayKeys = new Set([
    ...thisSets.map((s) => dayKey(s.startedAt, tz)),
    ...thisLogged.map((row) => row.date),
  ]);
  const allDays = new Set([
    ...input.sets.map((s) => dayKey(s.startedAt, tz)),
    ...logged.map((row) => row.date),
  ]);
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const key = dayKey(end - i * DAY, tz);
    if (allDays.has(key)) streak++;
    else if (i > 0) break;
  }
  const weaknesses = findWeaknesses(current);
  return {
    version: 1,
    trainee: input.trainee,
    weekStart,
    weekEnd,
    thisWeek,
    lastWeek,
    consistency: { activeDays: activeDayKeys.size, streakDays: streak },
    improvements: [...new Set(improvements)].slice(0, 6),
    weaknesses,
    exercises,
    corrective: correctivePlan(weaknesses, 'This week’s corrective'),
    headline: weekHeadline(thisWeek.sessions + (logbook?.sessions ?? 0)),
    logbook,
    nutrition,
    checkIns: {
      count: checkIns.length,
      energy:
        mean(checkIns.map((c) => c.energy)) === null
          ? null
          : round(mean(checkIns.map((c) => c.energy))!, 1),
      soreness:
        mean(checkIns.map((c) => c.soreness)) === null
          ? null
          : round(mean(checkIns.map((c) => c.soreness))!, 1),
      sleepHours:
        mean(checkIns.map((c) => c.sleepHours)) === null
          ? null
          : round(mean(checkIns.map((c) => c.sleepHours))!, 1),
    },
  };
}

function weekHeadline(sessions: number) {
  return sessions === 0
    ? 'No training saved this week. A short mobility flow is a great restart.'
    : sessions >= 4
      ? 'Huge week! Consistency like this is how transformations happen.'
      : sessions >= 2
        ? 'Good week of training. Keep stacking sessions.'
        : 'One session down. Aim for two or three next week.';
}

/** Plain-text summary for WhatsApp and the email text part. */
export function sessionReportText(report: SessionReport, studioName = 'Geez Squad') {
  const lines = [
    `🏋️ ${studioName} session report`,
    `${report.trainee.name} · ${report.title}`,
    `Overall: ${report.scores.overall}/100 (${report.grade})`,
    `⏱ ${report.activeMinutes} active min · 🔥 ~${report.calories.kcal} kcal (estimate)`,
    `✅ ${report.totals.completedSets}/${report.totals.sets} sets · ${report.totals.reps} reps${report.totals.holdSeconds ? ` · ${report.totals.holdSeconds}s holds` : ''}`,
    report.scores.form !== null ? `🎯 Form estimate: ${report.scores.form}%` : '',
    '',
    ...(report.strengths.length
      ? ['💪 Strengths:', ...report.strengths.map((s) => `• ${s}`), '']
      : []),
    ...(report.weaknesses.length
      ? ['🔧 Work on:', ...report.weaknesses.map((w) => `• ${w.name}: ${ISSUE_LABEL[w.issue]}`), '']
      : []),
    `📋 ${report.corrective.title}: ${report.corrective.summary}`,
    '',
    `Coach ${report.coachName}`,
  ];
  return lines.filter((line, i, all) => line !== '' || all[i - 1] !== '').join('\n');
}

export function weeklyReportText(report: WeeklyReport, studioName = 'Geez Squad') {
  const w = report.thisWeek;
  const lines = [
    `📈 ${studioName} weekly progress · ${report.weekStart} to ${report.weekEnd}`,
    report.trainee.name,
    report.headline,
    '',
    `Sessions ${w.sessions} · Sets ${w.sets} · Reps ${w.reps} · ${w.activeMinutes} active min · ~${w.kcal} kcal`,
    ...(report.logbook
      ? [
          `🗒 Coached sessions ${report.logbook.sessions} (${report.logbook.online} online) · ${report.logbook.minutes} min · ~${report.logbook.kcal} kcal · ${report.logbook.mobilityMinutes} min mobility`,
        ]
      : []),
    ...(report.nutrition
      ? [
          `🍽 Food logged ${report.nutrition.daysLogged}/7 days${report.nutrition.avgKcal !== null ? ` · ~${report.nutrition.avgKcal} kcal/day` : ''}${report.nutrition.avgProtein !== null ? ` · ${report.nutrition.avgProtein} g protein/day` : ''}`,
        ]
      : []),
    `Streak: ${report.consistency.streakDays} days`,
    '',
    ...(report.improvements.length
      ? ['🚀 Improvements:', ...report.improvements.map((s) => `• ${s}`), '']
      : []),
    ...(report.weaknesses.length
      ? [
          '🔧 Focus next:',
          ...report.weaknesses.map((s) => `• ${s.name}: ${ISSUE_LABEL[s.issue]}`),
          '',
        ]
      : []),
    `📋 ${report.corrective.title}: ${report.corrective.summary}`,
  ];
  return lines.join('\n');
}
