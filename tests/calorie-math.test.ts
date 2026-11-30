import { describe, expect, it } from 'vitest';
import {
  burnedKcal,
  calorieDay,
  calorieWeek,
  estimateDailyCalories,
  foodEquivalents,
} from '@/lib/calorie-math';
import type { NutritionEntry } from '@/lib/nutrition';

const entry = (partial: Partial<NutritionEntry>): NutritionEntry => ({
  id: crypto.randomUUID(),
  date: '2026-11-30',
  meal: 'Lunch',
  description: 'Meal',
  calories: null,
  protein: null,
  carbs: null,
  fat: null,
  waterMl: 0,
  ...partial,
});

describe('burn estimate', () => {
  it('uses MET × 3.5 × kg ÷ 200 per minute', () => {
    expect(burnedKcal(8, 70, 30)).toBe(294);
    expect(burnedKcal(5, 60, 45)).toBe(236);
    expect(burnedKcal(5, 0, 45)).toBe(0);
    expect(burnedKcal(5, 60, -1)).toBe(0);
  });
  it('turns kcal into familiar foods in halves', () => {
    const foods = foodEquivalents(294);
    expect(foods.find((f) => f.id === 'idli')?.text).toBe('5 idlis');
    expect(foods.find((f) => f.id === 'samosa')?.text).toBe('1 samosa');
    expect(foodEquivalents(10)).toEqual([]);
    expect(foodEquivalents(30).map((f) => f.text)).toEqual(['½ idli', '½ banana']);
    expect(foodEquivalents(90).find((f) => f.id === 'idli')?.text).toBe('1½ idlis');
  });
});

describe('daily target estimate', () => {
  it('follows Mifflin–St Jeor with activity and goal', () => {
    // 10×70 + 6.25×175 − 5×30 + 5 = 1648.75 → ×1.55 → ×0.85 = 2172 → 2170
    expect(
      estimateDailyCalories({
        sex: 'male',
        age: 30,
        heightCm: 175,
        weightKg: 70,
        activity: 'moderate',
        goal: 'lose',
      }),
    ).toBe(2170);
    // 10×60 + 6.25×160 − 5×28 − 161 = 1299 → ×1.2 = 1558.8 → 1560
    expect(
      estimateDailyCalories({
        sex: 'female',
        age: 28,
        heightCm: 160,
        weightKg: 60,
        activity: 'sedentary',
        goal: 'maintain',
      }),
    ).toBe(1560);
  });
  it('refuses implausible inputs and never goes below 1200', () => {
    const base = { sex: 'female' as const, activity: 'sedentary' as const, goal: 'lose' as const };
    expect(estimateDailyCalories({ ...base, age: 12, heightCm: 150, weightKg: 40 })).toBeNull();
    expect(estimateDailyCalories({ ...base, age: 30, heightCm: 150, weightKg: 300 })).toBeNull();
    expect(estimateDailyCalories({ ...base, age: 80, heightCm: 140, weightKg: 35 })).toBe(1200);
  });
});

describe('calorie day', () => {
  const entries = [
    entry({ meal: 'Breakfast', calories: 350 }),
    entry({ meal: 'Lunch', calories: 600 }),
    entry({ meal: 'Snack', calories: null }),
    entry({ meal: 'Water', waterMl: 500 }),
  ];
  it('adds eaten energy by meal and counts entries without energy', () => {
    const day = calorieDay(entries, 2000);
    expect(day.eaten).toBe(950);
    expect(day.remaining).toBe(1050);
    expect(day.unknown).toBe(1);
    expect(day.status).toBe('under');
    expect(day.meals.find((m) => m.meal === 'Lunch')).toEqual({
      meal: 'Lunch',
      kcal: 600,
      entries: 1,
    });
    expect(day.meals.map((m) => m.meal)).not.toContain('Water');
  });
  it('reports near, over and no target', () => {
    expect(calorieDay(entries, 1000).status).toBe('near');
    expect(calorieDay(entries, 800).status).toBe('over');
    expect(calorieDay(entries, 800).remaining).toBe(-150);
    const none = calorieDay(entries, null);
    expect(none.status).toBe('none');
    expect(none.remaining).toBeNull();
    expect(none.share).toBe(0);
  });
  it('sums a week per day, oldest first', () => {
    const week = calorieWeek(
      [...entries, entry({ date: '2026-11-29', calories: 1800 })],
      ['2026-11-29', '2026-11-30'],
    );
    expect(week).toEqual([
      { day: '2026-11-29', kcal: 1800 },
      { day: '2026-11-30', kcal: 950 },
    ]);
  });
});
