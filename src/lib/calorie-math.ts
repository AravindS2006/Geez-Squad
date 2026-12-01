/**
 * Calorie maths shared by the landing page's burn calculator and the trainee's calorie tracker.
 * Pure and unit tested. Every number here is an estimate for coaching conversations, not a
 * medical or clinical measure.
 */
import type { NutritionEntry } from './nutrition';
import { MEAL_ORDER, type Meal } from './nutrition-foods';

export type Activity = {
  id: string;
  label: string;
  emoji: string;
  /** Metabolic equivalent (Compendium of Physical Activities, rounded). */
  met: number;
};

export const ACTIVITIES: Activity[] = [
  { id: 'strength', label: 'Strength training', emoji: '🏋️', met: 5 },
  { id: 'hiit', label: 'HIIT circuit', emoji: '⚡', met: 8 },
  { id: 'skipping', label: 'Skipping rope', emoji: '🪢', met: 11 },
  { id: 'ropes', label: 'Battle ropes', emoji: '🌊', met: 10 },
  { id: 'kickboxing', label: 'Kickboxing', emoji: '🥊', met: 7.5 },
  { id: 'yoga', label: 'Yoga & mobility', emoji: '🧘', met: 2.5 },
  { id: 'walk', label: 'Brisk walk', emoji: '🚶', met: 4.3 },
];

/** MET values by library group (Compendium-style ranges for bodyweight training). */
export const GROUP_MET: Record<string, number> = {
  Mobility: 2.8,
  Core: 3.8,
  'Lower body': 5,
  'Upper body': 4.5,
  Strength: 5,
  Conditioning: 8,
};

/** Estimated kcal burned: MET × 3.5 × kg ÷ 200 per minute, rounded. */
export function burnedKcal(met: number, weightKg: number, minutes: number): number {
  if (!(met > 0) || !(weightKg > 0) || !(minutes > 0)) return 0;
  return Math.round(((met * 3.5 * weightKg) / 200) * minutes);
}

/** Familiar foods (approximate kcal per piece) to make a number feel real. */
export const FOOD_EQUIVALENTS = [
  { id: 'idli', label: 'idli', plural: 'idlis', emoji: '🍥', kcal: 58 },
  { id: 'banana', label: 'banana', plural: 'bananas', emoji: '🍌', kcal: 105 },
  { id: 'dosa', label: 'plain dosa', plural: 'plain dosas', emoji: '🥞', kcal: 133 },
  { id: 'gulab', label: 'gulab jamun', plural: 'gulab jamuns', emoji: '🍡', kcal: 150 },
  { id: 'samosa', label: 'samosa', plural: 'samosas', emoji: '🥟', kcal: 260 },
] as const;

/** The food equivalents of `kcal`, in halves, skipping foods that round to nothing. */
export function foodEquivalents(kcal: number) {
  return FOOD_EQUIVALENTS.map((food) => {
    const count = Math.round((kcal / food.kcal) * 2) / 2;
    const whole = Math.floor(count);
    const amount = count % 1 ? `${whole || ''}½` : String(count);
    return { ...food, count, text: `${amount} ${count <= 1 ? food.label : food.plural}` };
  }).filter((food) => food.count >= 0.5);
}

export type Sex = 'female' | 'male';
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'athlete';
export type CalorieGoal = 'lose' | 'maintain' | 'gain';

export const ACTIVITY_FACTORS: Record<ActivityLevel, { label: string; factor: number }> = {
  sedentary: { label: 'Mostly sitting', factor: 1.2 },
  light: { label: 'Training 1–3 days a week', factor: 1.375 },
  moderate: { label: 'Training 3–5 days a week', factor: 1.55 },
  active: { label: 'Training 6–7 days a week', factor: 1.725 },
  athlete: { label: 'Twice a day or a physical job', factor: 1.9 },
};

export const GOAL_ADJUST: Record<CalorieGoal, { label: string; factor: number }> = {
  lose: { label: 'Lose fat (about 15% below)', factor: 0.85 },
  maintain: { label: 'Maintain', factor: 1 },
  gain: { label: 'Build muscle (about 10% above)', factor: 1.1 },
};

/**
 * A suggested daily energy target (Mifflin–St Jeor × activity × goal), rounded to 10 kcal and
 * never below 1200. Returns null for values outside sensible adult ranges.
 */
export function estimateDailyCalories(input: {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: CalorieGoal;
}): number | null {
  const { sex, age, heightCm, weightKg, activity, goal } = input;
  if (!(age >= 16 && age <= 90) || !(heightCm >= 120 && heightCm <= 230)) return null;
  if (!(weightKg >= 30 && weightKg <= 250)) return null;
  const bmr = 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161);
  const total = bmr * ACTIVITY_FACTORS[activity].factor * GOAL_ADJUST[goal].factor;
  return Math.max(1200, Math.round(total / 10) * 10);
}

export type CalorieDay = {
  /** Sum of the entries that include energy. */
  eaten: number;
  /** Entries that are food (not water) but have no energy value. */
  unknown: number;
  target: number | null;
  /** Target minus eaten (negative when over), or null without a target. */
  remaining: number | null;
  /** 0..1 of the target, capped at 1 (0 without a target). */
  share: number;
  status: 'none' | 'under' | 'near' | 'over';
  meals: { meal: Meal; kcal: number; entries: number }[];
};

/** One day's calorie picture from that day's journal entries. */
export function calorieDay(entries: NutritionEntry[], target: number | null): CalorieDay {
  const food = entries.filter((entry) => entry.meal !== 'Water');
  const eaten = food.reduce((sum, entry) => sum + (entry.calories ?? 0), 0);
  const unknown = food.filter((entry) => entry.calories === null).length;
  const remaining = target === null ? null : target - eaten;
  const share = target ? Math.min(1, eaten / target) : 0;
  const status: CalorieDay['status'] =
    target === null || target <= 0
      ? 'none'
      : eaten > target * 1.05
        ? 'over'
        : eaten >= target * 0.9
          ? 'near'
          : 'under';
  const meals = MEAL_ORDER.filter((meal) => meal !== 'Water').map((meal) => {
    const items = food.filter((entry) => entry.meal === meal);
    return {
      meal,
      kcal: items.reduce((sum, entry) => sum + (entry.calories ?? 0), 0),
      entries: items.length,
    };
  });
  return { eaten, unknown, target, remaining, share, status, meals };
}

/** Logged energy per day for `days` (YYYY-MM-DD, oldest first). */
export function calorieWeek(entries: NutritionEntry[], days: string[]) {
  return days.map((day) => ({
    day,
    kcal: entries
      .filter((entry) => entry.date === day && entry.meal !== 'Water')
      .reduce((sum, entry) => sum + (entry.calories ?? 0), 0),
  }));
}
