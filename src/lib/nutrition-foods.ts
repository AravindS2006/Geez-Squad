/**
 * Quick-add foods for the nutrition journal: everyday South Indian and gym staples with
 * approximate values per typical serving. They only prefill the form; the member adjusts
 * them to their portion before saving, and the values stay labelled as approximate.
 */
export type Meal = 'Breakfast' | 'Lunch' | 'Dinner' | 'Snack' | 'Water';

export type QuickFood = {
  id: string;
  name: string;
  emoji: string;
  meal: Exclude<Meal, 'Water'>;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  waterMl?: number;
};

export const QUICK_FOODS: QuickFood[] = [
  {
    id: 'idli',
    name: 'Idli × 2 with sambar',
    emoji: '🍚',
    meal: 'Breakfast',
    calories: 220,
    protein: 7,
    carbs: 42,
    fat: 2,
  },
  {
    id: 'dosa',
    name: 'Plain dosa with chutney',
    emoji: '🥞',
    meal: 'Breakfast',
    calories: 250,
    protein: 6,
    carbs: 38,
    fat: 8,
  },
  {
    id: 'pongal',
    name: 'Ven pongal (1 cup)',
    emoji: '🍲',
    meal: 'Breakfast',
    calories: 300,
    protein: 9,
    carbs: 45,
    fat: 9,
  },
  {
    id: 'oats',
    name: 'Oats with milk and banana',
    emoji: '🥣',
    meal: 'Breakfast',
    calories: 320,
    protein: 12,
    carbs: 52,
    fat: 7,
  },
  {
    id: 'omelette',
    name: 'Omelette (2 eggs)',
    emoji: '🍳',
    meal: 'Breakfast',
    calories: 180,
    protein: 13,
    carbs: 2,
    fat: 13,
  },
  {
    id: 'chapati',
    name: 'Chapati × 2 with dal',
    emoji: '🫓',
    meal: 'Lunch',
    calories: 360,
    protein: 14,
    carbs: 58,
    fat: 8,
  },
  {
    id: 'sambar-rice',
    name: 'Sambar rice (1 plate)',
    emoji: '🍛',
    meal: 'Lunch',
    calories: 420,
    protein: 12,
    carbs: 72,
    fat: 8,
  },
  {
    id: 'curd-rice',
    name: 'Curd rice (1 cup)',
    emoji: '🍚',
    meal: 'Lunch',
    calories: 280,
    protein: 8,
    carbs: 44,
    fat: 7,
  },
  {
    id: 'chicken',
    name: 'Chicken curry (150 g)',
    emoji: '🍗',
    meal: 'Dinner',
    calories: 300,
    protein: 30,
    carbs: 6,
    fat: 17,
  },
  {
    id: 'paneer',
    name: 'Paneer tikka (100 g)',
    emoji: '🧀',
    meal: 'Dinner',
    calories: 260,
    protein: 18,
    carbs: 6,
    fat: 18,
  },
  {
    id: 'fish',
    name: 'Grilled fish (150 g)',
    emoji: '🐟',
    meal: 'Dinner',
    calories: 220,
    protein: 34,
    carbs: 0,
    fat: 9,
  },
  {
    id: 'sprouts',
    name: 'Sprouts salad',
    emoji: '🥗',
    meal: 'Snack',
    calories: 150,
    protein: 9,
    carbs: 22,
    fat: 2,
  },
  {
    id: 'coconut',
    name: 'Tender coconut',
    emoji: '🥥',
    meal: 'Snack',
    calories: 60,
    protein: 1,
    carbs: 14,
    fat: 0,
    waterMl: 300,
  },
  {
    id: 'banana',
    name: 'Banana',
    emoji: '🍌',
    meal: 'Snack',
    calories: 105,
    protein: 1,
    carbs: 27,
    fat: 0,
  },
  {
    id: 'shake',
    name: 'Whey protein shake',
    emoji: '🥤',
    meal: 'Snack',
    calories: 130,
    protein: 24,
    carbs: 4,
    fat: 2,
    waterMl: 300,
  },
];

export const MEAL_EMOJI: Record<Meal, string> = {
  Breakfast: '🌅',
  Lunch: '☀️',
  Dinner: '🌙',
  Snack: '🍎',
  Water: '💧',
};

export const MEAL_ORDER: Meal[] = ['Breakfast', 'Lunch', 'Snack', 'Dinner', 'Water'];

/** The meal that fits the current studio (IST) hour, for a sensible default. */
export function mealForHour(hour: number): Exclude<Meal, 'Water'> {
  if (hour < 11) return 'Breakfast';
  if (hour < 15) return 'Lunch';
  if (hour < 19) return 'Snack';
  return 'Dinner';
}

/** Share of energy from protein, carbs and fat (4/4/9 kcal per gram), in whole percent. */
export function macroSplit(protein: number, carbs: number, fat: number) {
  const kcal = protein * 4 + carbs * 4 + fat * 9;
  if (!kcal) return null;
  const p = Math.round(((protein * 4) / kcal) * 100);
  const c = Math.round(((carbs * 4) / kcal) * 100);
  return { protein: p, carbs: c, fat: Math.max(0, 100 - p - c) };
}

/** Consecutive logged days ending on `today` (or yesterday when today is still empty). */
export function loggingStreak(datesWithEntries: Set<string>, today: string) {
  const step = (day: string) => {
    const date = new Date(`${day}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10);
  };
  let cursor = datesWithEntries.has(today) ? today : step(today);
  let streak = 0;
  while (datesWithEntries.has(cursor)) {
    streak += 1;
    cursor = step(cursor);
  }
  return streak;
}
