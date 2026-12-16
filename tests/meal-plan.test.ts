import { photoSuggestions } from '@/lib/meal-photo';
import { expect, it } from 'vitest';
import { emptyWeek, mealIdeas, mealShopping } from '@/lib/meal-plan';
import { parseFoodText } from '@/lib/food-model';
import { mealWeekSchema } from '@/lib/nutrition';
it('can estimate every suggested dish from the local catalogue', () => {
  for (const idea of mealIdeas) {
    const parsed = parseFoodText(idea.line);
    expect(parsed.unknown, idea.line).toEqual([]);
    expect(parsed.items.length).toBe(idea.line.split(',').length);
    expect(parsed.total.kcal).toBeGreaterThan(0);
  }
});
it('aggregates portions but lists custom dishes separately', () => {
  const week = emptyWeek();
  week[0].Breakfast = week[1].Breakfast = '2 idli, 1 cup sambar';
  week[2].Lunch = 'house special';
  week[3].Dinner = '100 g paneer';
  const result = mealShopping(week);
  expect(result.custom).toContain('house special');
  expect(result.ingredients).toContain('Idli batter');
  expect(result.portions).toContainEqual({ name: 'Idli (piece)', total: 4 });
  expect(result.portions).toContainEqual({ name: 'Paneer (g)', total: 100 });
  expect(mealWeekSchema.safeParse(week).success).toBe(true);
  expect(mealWeekSchema.safeParse(week.slice(1)).success).toBe(false);
});

it('keeps only catalogue-backed photo estimates and bounds quantities', () => {
  expect(
    photoSuggestions({
      items: [
        { id: 'idli', servings: 2 },
        { id: 'unknown', servings: 1 },
        { id: 'paneer', servings: 1.5 },
      ],
    }),
  ).toEqual(['2 idli', '150 g paneer']);
  expect(() => photoSuggestions({ items: [{ id: 'rice', servings: -1 }] })).toThrow();
});
