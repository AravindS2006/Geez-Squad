import { describe, expect, it } from 'vitest';
import { loggingStreak, macroSplit, mealForHour, QUICK_FOODS } from '@/lib/nutrition-foods';
import { nutritionEntrySchema } from '@/lib/nutrition';

describe('nutrition quick add', () => {
  it('only offers presets the journal schema accepts', () => {
    for (const food of QUICK_FOODS)
      expect(
        nutritionEntrySchema.safeParse({
          id: '6f1c2c1e-1b7c-4d7a-9a59-3b7b6d1f0a11',
          date: '2026-11-30',
          meal: food.meal,
          description: food.name,
          calories: food.calories,
          protein: food.protein,
          carbs: food.carbs,
          fat: food.fat,
          waterMl: food.waterMl ?? 0,
        }).success,
      ).toBe(true);
  });
  it('suggests the meal for the time of day', () => {
    expect(mealForHour(7)).toBe('Breakfast');
    expect(mealForHour(13)).toBe('Lunch');
    expect(mealForHour(17)).toBe('Snack');
    expect(mealForHour(21)).toBe('Dinner');
  });
  it('splits energy by macro and handles an empty day', () => {
    expect(macroSplit(25, 50, 0)).toEqual({ protein: 33, carbs: 67, fat: 0 });
    expect(macroSplit(0, 0, 0)).toBeNull();
  });
  it('counts a logging streak that survives an empty today', () => {
    const days = new Set(['2026-11-27', '2026-11-28', '2026-11-29']);
    expect(loggingStreak(days, '2026-11-30')).toBe(3);
    expect(loggingStreak(new Set([...days, '2026-11-30']), '2026-11-30')).toBe(4);
    expect(loggingStreak(days, '2026-12-02')).toBe(0);
  });
});
