/**
 * Pure, deterministic helpers for nutrition analytics, quick journal repeat actions, meal-plan
 * daily estimates, and honest coaching insights. Missing values remain `null` and are always
 * surfaced separately from explicit zeros — nothing here guesses unlogged nutrition.
 */
import { parseFoodText } from './food-model';
import {
  MEAL_PLAN_SLOTS,
  nutritionTotals,
  type MealAdherenceSummary,
  type MealDay,
  type NutritionEntry,
  type NutritionProfile,
} from './nutrition';
import {
  MEAL_ORDER,
  loggingStreak,
  macroSplit,
  type Meal,
  type QuickFood,
} from './nutrition-foods';
import { addDays } from './studio-operations';

export type DailyNutritionPoint = {
  date: string;
  entries: number;
  foodEntries: number;
  coachEntries: number;
  kcal: number;
  kcalKnown: number;
  protein: number;
  proteinKnown: number;
  carbs: number;
  fat: number;
  waterMl: number;
  missingCalories: number;
  missingProtein: number;
  adherencePercent: number | null;
  plannedMeals: number;
  confirmedMeals: number;
};

export type NutritionWindowSummary = {
  loggedDays: number;
  totalDays: number;
  foodDays: number;
  waterDays: number;
  totalEntries: number;
  coachEntries: number;
  incompleteFoodEntries: number;
  avgKcal: number | null;
  avgProtein: number | null;
  avgWaterMl: number | null;
  daysOnCalorieTarget: number;
  daysOnProteinTarget: number;
  daysOnWaterTarget: number;
  activeStreak: number;
  windowStreak: number;
  bestProteinDay: DailyNutritionPoint | null;
  bestWaterDay: DailyNutritionPoint | null;
};

export type MealBreakdownRow = {
  meal: Meal;
  entries: number;
  kcal: number;
  protein: number;
  waterMl: number;
  missingCalories: number;
};

export type NutritionInsight = {
  id: string;
  tone: 'good' | 'info' | 'warn';
  title: string;
  detail: string;
  metric?: string;
  action?: 'journal' | 'meal-plan' | 'targets' | 'water';
  actionLabel?: string;
};

export type MealDayEstimate = {
  plannedCount: number;
  estimatedCount: number;
  hasUnknown: boolean;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  split: { protein: number; carbs: number; fat: number } | null;
};

export type PlanTargetComparison = {
  kcal: { target: number; estimated: number; diff: number; percent: number } | null;
  protein: { target: number; estimated: number; diff: number; percent: number } | null;
  hasAny: boolean;
};

const round1 = (value: number) => Math.round(value * 10) / 10;

export function formatShortDate(date: string): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });
}

export function formatWaterGlasses(ml: number): string {
  const glasses = Math.round((ml / 250) * 10) / 10;
  return `${glasses} ${glasses === 1 ? 'glass' : 'glasses'}`;
}

export function formatKcal(value: number): string {
  return `${Math.round(value).toLocaleString('en-IN')} kcal`;
}

/** Builds per-day nutrition and meal-adherence series across `days` (oldest first). */
export function dailyMetricSeries(
  entries: (NutritionEntry & { byCoach?: boolean })[],
  days: string[],
  adherence?: MealAdherenceSummary | null,
): DailyNutritionPoint[] {
  const adherenceByDate = new Map((adherence?.days ?? []).map((row) => [row.date, row]));
  return days.map((date) => {
    const rows = entries.filter((entry) => entry.date === date);
    const foodRows = rows.filter((entry) => entry.meal !== 'Water');
    const totals = nutritionTotals(rows);
    const mealRow = adherenceByDate.get(date);
    const plannedMeals = mealRow?.planned ?? 0;
    const confirmedMeals = mealRow?.confirmed ?? 0;
    return {
      date,
      entries: rows.length,
      foodEntries: foodRows.length,
      coachEntries: rows.filter((entry) => entry.byCoach).length,
      kcal: Math.round(totals.calories.value),
      kcalKnown: totals.calories.known,
      protein: round1(totals.protein.value),
      proteinKnown: totals.protein.known,
      carbs: round1(totals.carbs.value),
      fat: round1(totals.fat.value),
      waterMl: totals.waterMl,
      missingCalories: foodRows.filter((entry) => entry.calories === null).length,
      missingProtein: foodRows.filter((entry) => entry.protein === null).length,
      adherencePercent: plannedMeals > 0 ? Math.round((confirmedMeals / plannedMeals) * 100) : null,
      plannedMeals,
      confirmedMeals,
    };
  });
}

/** Summarizes a multi-day nutrition window without conflating unlogged days with zero intake. */
export function summarizeNutritionWindow({
  series,
  profile,
  today,
  allEntries,
}: {
  series: DailyNutritionPoint[];
  profile: Pick<NutritionProfile, 'calories' | 'protein' | 'waterMl'>;
  today: string;
  allEntries: NutritionEntry[];
}): NutritionWindowSummary {
  const loggedRows = series.filter((row) => row.entries > 0);
  const kcalDays = series.filter((row) => row.kcalKnown > 0);
  const proteinDays = series.filter((row) => row.proteinKnown > 0);
  const waterDays = series.filter((row) => row.waterMl > 0);

  const loggedDates = new Set(allEntries.map((entry) => entry.date));
  const lastDate = series[series.length - 1]?.date ?? today;

  const avg = (items: number[]) =>
    items.length ? items.reduce((sum, n) => sum + n, 0) / items.length : null;

  const avgKcalRaw = avg(kcalDays.map((row) => row.kcal));
  const avgProteinRaw = avg(proteinDays.map((row) => row.protein));
  const avgWaterRaw = avg(waterDays.map((row) => row.waterMl));

  const bestProteinDay = proteinDays.reduce<DailyNutritionPoint | null>(
    (best, row) => (!best || row.protein > best.protein ? row : best),
    null,
  );
  const bestWaterDay = waterDays.reduce<DailyNutritionPoint | null>(
    (best, row) => (!best || row.waterMl > best.waterMl ? row : best),
    null,
  );

  return {
    loggedDays: loggedRows.length,
    totalDays: series.length,
    foodDays: series.filter((row) => row.foodEntries > 0).length,
    waterDays: waterDays.length,
    totalEntries: series.reduce((sum, row) => sum + row.entries, 0),
    coachEntries: series.reduce((sum, row) => sum + row.coachEntries, 0),
    incompleteFoodEntries: series.reduce((sum, row) => sum + row.missingCalories, 0),
    avgKcal: avgKcalRaw === null ? null : Math.round(avgKcalRaw),
    avgProtein: avgProteinRaw === null ? null : round1(avgProteinRaw),
    avgWaterMl: avgWaterRaw === null ? null : Math.round(avgWaterRaw),
    daysOnCalorieTarget:
      profile.calories && profile.calories > 0
        ? kcalDays.filter(
            (row) => row.kcal >= profile.calories! * 0.9 && row.kcal <= profile.calories! * 1.05,
          ).length
        : 0,
    daysOnProteinTarget:
      profile.protein && profile.protein > 0
        ? proteinDays.filter((row) => row.protein >= profile.protein!).length
        : 0,
    daysOnWaterTarget:
      profile.waterMl && profile.waterMl > 0
        ? waterDays.filter((row) => row.waterMl >= profile.waterMl!).length
        : 0,
    activeStreak: loggingStreak(loggedDates, today),
    windowStreak: loggingStreak(loggedDates, lastDate),
    bestProteinDay,
    bestWaterDay,
  };
}

/** Per-meal summary for a single selected day. */
export function mealBreakdown(entries: NutritionEntry[]): MealBreakdownRow[] {
  return MEAL_ORDER.map((meal) => {
    const rows = entries.filter((entry) => entry.meal === meal);
    return {
      meal,
      entries: rows.length,
      kcal: Math.round(rows.reduce((sum, entry) => sum + (entry.calories ?? 0), 0)),
      protein: round1(rows.reduce((sum, entry) => sum + (entry.protein ?? 0), 0)),
      waterMl: rows.reduce((sum, entry) => sum + entry.waterMl, 0),
      missingCalories:
        meal === 'Water' ? 0 : rows.filter((entry) => entry.calories === null).length,
    };
  });
}

/** Food entries logged on the day before `selectedDate` (water excluded for honest repeat). */
export function yesterdayFoodEntries(
  entries: NutritionEntry[],
  selectedDate: string,
): NutritionEntry[] {
  const yesterday = addDays(selectedDate, -1);
  return entries
    .filter((entry) => entry.date === yesterday && entry.meal !== 'Water')
    .sort((a, b) => MEAL_ORDER.indexOf(a.meal as Meal) - MEAL_ORDER.indexOf(b.meal as Meal));
}

/**
 * Deduplicated recent food entries from other days in the loaded window, newest first,
 * so members can re-log everyday meals in one tap without re-typing values.
 */
export function recentRepeatableEntries(
  entries: NutritionEntry[],
  selectedDate: string,
  limit = 6,
): NutritionEntry[] {
  const seen = new Set<string>();
  const sorted = [...entries]
    .filter((entry) => entry.date !== selectedDate && entry.meal !== 'Water')
    .sort((a, b) => b.date.localeCompare(a.date));
  const unique: NutritionEntry[] = [];
  for (const entry of sorted) {
    const key = `${entry.meal}|${entry.description.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(entry);
    if (unique.length >= limit) break;
  }
  return unique;
}

/** Scales a quick-add food preset while keeping schema-valid integer kcal/water and 0.1 g macros. */
export function scaleQuickFood(food: QuickFood, multiplier: number): QuickFood {
  const safe = Number.isFinite(multiplier) && multiplier > 0 ? multiplier : 1;
  return {
    ...food,
    calories: Math.round(food.calories * safe),
    protein: round1(food.protein * safe),
    carbs: round1(food.carbs * safe),
    fat: round1(food.fat * safe),
    waterMl: food.waterMl ? Math.round(food.waterMl * safe) : undefined,
  };
}

/** Estimates nutrition totals for one day of a weekly meal plan using the local food model. */
export function mealPlanDayEstimate(day: MealDay): MealDayEstimate {
  let plannedCount = 0;
  let estimatedCount = 0;
  let hasUnknown = false;
  let kcal = 0;
  let protein = 0;
  let carbs = 0;
  let fat = 0;
  let fiber = 0;
  for (const slot of MEAL_PLAN_SLOTS) {
    const line = day[slot].trim();
    if (!line) continue;
    plannedCount += 1;
    const parsed = parseFoodText(line);
    if (parsed.unknown.length > 0 || parsed.items.length === 0) {
      hasUnknown = true;
    }
    if (parsed.items.length > 0) {
      estimatedCount += 1;
      kcal += parsed.total.kcal;
      protein += parsed.total.protein;
      carbs += parsed.total.carbs;
      fat += parsed.total.fat;
      fiber += parsed.total.fiber;
    }
  }
  const rProtein = round1(protein);
  const rCarbs = round1(carbs);
  const rFat = round1(fat);
  return {
    plannedCount,
    estimatedCount,
    hasUnknown,
    kcal: Math.round(kcal),
    protein: rProtein,
    carbs: rCarbs,
    fat: rFat,
    fiber: round1(fiber),
    split: macroSplit(rProtein, rCarbs, rFat),
  };
}

/**
 * Compares a daily meal-plan estimate against optional saved targets.
 * Returns null metrics when no foods could be estimated or no target is set.
 */
export function compareEstimateToTargets(
  estimate: MealDayEstimate,
  targets?: Pick<NutritionProfile, 'calories' | 'protein'> | null,
): PlanTargetComparison {
  if (!targets || estimate.estimatedCount === 0) {
    return { kcal: null, protein: null, hasAny: false };
  }
  const kcal =
    targets.calories && targets.calories > 0
      ? {
          target: targets.calories,
          estimated: estimate.kcal,
          diff: Math.round(estimate.kcal - targets.calories),
          percent: Math.round((estimate.kcal / targets.calories) * 100),
        }
      : null;
  const protein =
    targets.protein && targets.protein > 0
      ? {
          target: targets.protein,
          estimated: estimate.protein,
          diff: round1(estimate.protein - targets.protein),
          percent: Math.round((estimate.protein / targets.protein) * 100),
        }
      : null;
  return { kcal, protein, hasAny: kcal !== null || protein !== null };
}

/**
 * Generates up to 4 prioritized, honest, role-aware nutrition insights.
 * Every numeric statement reflects explicitly logged data only.
 */
export function buildNutritionInsights({
  own,
  date,
  today,
  dayEntries,
  profile,
  summary,
  adherence,
  burnedKcal = null,
}: {
  own: boolean;
  date: string;
  today: string;
  dayEntries: NutritionEntry[];
  profile: Pick<NutritionProfile, 'calories' | 'protein' | 'waterMl'>;
  summary: NutritionWindowSummary;
  adherence?: MealAdherenceSummary | null;
  burnedKcal?: number | null;
}): NutritionInsight[] {
  const insights: NutritionInsight[] = [];
  const totals = nutritionTotals(dayEntries);
  const foodEntries = dayEntries.filter((entry) => entry.meal !== 'Water');
  const missingCalories = foodEntries.filter((entry) => entry.calories === null).length;
  const missingProtein = foodEntries.filter((entry) => entry.protein === null).length;
  const dayWord = date === today ? 'today' : `on ${formatShortDate(date)}`;

  if (missingCalories > 0 || missingProtein > 0) {
    const parts = [
      missingCalories > 0 ? `${missingCalories} missing energy` : '',
      missingProtein > 0 ? `${missingProtein} missing protein` : '',
    ].filter(Boolean);
    insights.push({
      id: 'missing-data',
      tone: 'warn',
      title: 'Incomplete nutrition entries',
      metric: `${Math.max(missingCalories, missingProtein)} incomplete`,
      detail: own
        ? `${parts.join(' and ')} ${dayWord}. Totals only include entered values.`
        : `Member has ${parts.join(' and ')} ${dayWord}. Review totals with caution.`,
      action: own ? 'journal' : undefined,
      actionLabel: own ? 'Review journal' : undefined,
    });
  }

  if (adherence && adherence.changedAfterConfirm > 0) {
    insights.push({
      id: 'plan-changed',
      tone: 'warn',
      title: 'Planned meals changed after confirmation',
      metric: `${adherence.changedAfterConfirm} to review`,
      detail: own
        ? 'Updated meals are not counted until you re-confirm them.'
        : 'Awaiting member review and re-confirmation for updated meals.',
      action: 'meal-plan',
      actionLabel: 'Open meal plan',
    });
  }

  if (profile.protein && profile.protein > 0) {
    const remaining = round1(profile.protein - totals.protein.value);
    if (totals.protein.known > 0 && remaining <= 0) {
      insights.push({
        id: 'protein-hit',
        tone: 'good',
        title: own ? `Protein target met ${dayWord}` : `Member met protein target ${dayWord}`,
        metric: `${totals.protein.value} / ${profile.protein} g`,
        detail:
          summary.daysOnProteinTarget > 1
            ? `Hit on ${summary.daysOnProteinTarget}/${summary.foodDays || summary.loggedDays} logged days this week.`
            : 'Logged protein reached the daily target.',
      });
    } else if (totals.protein.known > 0 && remaining > 0) {
      insights.push({
        id: 'protein-remaining',
        tone: 'info',
        title: own ? `${remaining} g protein left ${dayWord}` : `Protein gap ${dayWord}`,
        metric: `${totals.protein.value} / ${profile.protein} g`,
        detail:
          summary.avgProtein !== null
            ? `7-day logged average is ${summary.avgProtein} g/day across logged days.`
            : own
              ? 'Add a protein-rich meal or snack to close the gap.'
              : 'No multi-day protein average yet.',
        action: own ? 'journal' : 'targets',
        actionLabel: own ? 'Quick add food' : 'Review targets',
      });
    }
  } else if (foodEntries.length > 0 && own) {
    insights.push({
      id: 'set-targets',
      tone: 'info',
      title: 'Add optional targets',
      detail: 'Set daily energy, protein or water targets to unlock pacing insights.',
      action: 'targets',
      actionLabel: 'Set targets',
    });
  }

  if (burnedKcal && burnedKcal > 0 && totals.calories.known > 0) {
    const net = Math.round(totals.calories.value - burnedKcal);
    insights.push({
      id: 'training-fuel',
      tone: net < 800 && profile.calories !== null ? 'warn' : 'info',
      title: `Training day fueling (${formatKcal(burnedKcal)} est. burn)`,
      metric: `Net ${formatKcal(net)}`,
      detail: own
        ? `Estimated from logged training sessions ${dayWord}. Consider recovery protein and water.`
        : `Logged intake minus estimated training burn ${dayWord}. Check recovery fueling with the member.`,
    });
  }

  if (profile.waterMl && profile.waterMl > 0) {
    const remainingMl = profile.waterMl - totals.waterMl;
    if (remainingMl <= 0) {
      insights.push({
        id: 'water-hit',
        tone: 'good',
        title: `Water target met ${dayWord}`,
        metric: `${totals.waterMl.toLocaleString('en-IN')} ml`,
        detail: `Hit on ${summary.daysOnWaterTarget}/${summary.totalDays} days in this window.`,
      });
    } else if (remainingMl > 0 && insights.length < 4) {
      insights.push({
        id: 'water-remaining',
        tone: 'info',
        title: own
          ? `${remainingMl.toLocaleString('en-IN')} ml water left`
          : `Hydration behind target ${dayWord}`,
        metric: `≈ ${formatWaterGlasses(remainingMl)}`,
        detail: own
          ? `Logged ${totals.waterMl.toLocaleString('en-IN')} of ${profile.waterMl.toLocaleString('en-IN')} ml.`
          : `Member logged ${totals.waterMl.toLocaleString('en-IN')} of ${profile.waterMl.toLocaleString('en-IN')} ml.`,
        action: own ? 'water' : undefined,
        actionLabel: own ? '+250 ml' : undefined,
      });
    }
  }

  if (insights.length < 4 && adherence && adherence.planned > 0 && adherence.percent !== null) {
    insights.push({
      id: 'adherence-summary',
      tone: adherence.percent >= 70 ? 'good' : 'info',
      title: 'Weekly meal adherence',
      metric: `${adherence.percent}%`,
      detail: `${adherence.confirmed}/${adherence.planned} planned meals confirmed by the member in this 7-day window.`,
      action: 'meal-plan',
      actionLabel: 'View plan',
    });
  }

  if (insights.length < 4 && summary.loggedDays > 0) {
    insights.push({
      id: 'consistency',
      tone: summary.loggedDays >= 5 ? 'good' : 'info',
      title: `${summary.loggedDays}/${summary.totalDays} days logged`,
      metric: summary.activeStreak > 0 ? `${summary.activeStreak}-day streak` : undefined,
      detail: own
        ? 'Consistent entries make weekly averages far more reliable.'
        : summary.coachEntries > 0
          ? `${summary.coachEntries} ${summary.coachEntries === 1 ? 'entry' : 'entries'} logged by a coach in this window.`
          : 'All entries in this window were logged by the member.',
    });
  }

  return insights.slice(0, 4);
}
