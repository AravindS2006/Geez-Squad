import { describe, expect, it } from 'vitest';
import {
  FOODS,
  describeFoods,
  likelyMeal,
  parseFoodPhrase,
  parseFoodText,
  parseWater,
  splitFoodText,
} from '@/lib/food-model';

describe('food model: table', () => {
  it('has unique ids and sensible energy for every food', () => {
    expect(new Set(FOODS.map((food) => food.id)).size).toBe(FOODS.length);
    for (const food of FOODS) {
      // Beer's energy is mostly alcohol (7 kcal per g), which the macros do not include.
      if (food.id === 'beer') continue;
      // Energy from macros (4/4/9 kcal per g) within 30% (or 25 kcal) of the stated value.
      const fromMacros = food.protein * 4 + food.carbs * 4 + food.fat * 9;
      expect(
        Math.abs(fromMacros - food.kcal),
        `${food.id}: ${fromMacros} vs ${food.kcal}`,
      ).toBeLessThanOrEqual(Math.max(25, food.kcal * 0.3));
      expect(food.grams).toBeGreaterThan(0);
      expect(food.aliases.length).toBeGreaterThan(0);
    }
  });
});

describe('food model: reading what people type', () => {
  it('splits a line on commas, "and", "with" and plus signs', () => {
    expect(splitFoodText('2 idli, sambar and coffee + 1 banana')).toEqual([
      '2 idli',
      'sambar',
      'coffee',
      '1 banana',
    ]);
  });
  it('scales by count, household measure and weight', () => {
    expect(parseFoodPhrase('2 idli')).toMatchObject({ kcal: 116, protein: 4, servings: 2 });
    expect(parseFoodPhrase('idli x3')).toMatchObject({ servings: 3, kcal: 174 });
    expect(parseFoodPhrase('1 cup sambar')).toMatchObject({ kcal: 130, protein: 6 });
    expect(parseFoodPhrase('half cup rice')).toMatchObject({ kcal: 103, servings: 0.5 });
    expect(parseFoodPhrase('chicken breast 150g')).toMatchObject({
      kcal: 248,
      protein: 46.5,
      portion: '150 g',
    });
    expect(parseFoodPhrase('200 ml milk')).toMatchObject({ kcal: 100, protein: 6.4 });
    expect(parseFoodPhrase('1 scoop whey')).toMatchObject({ kcal: 120, protein: 24 });
    expect(parseFoodPhrase('10 almonds')).toMatchObject({ kcal: 70 });
    expect(parseFoodPhrase('1/2 plate chicken biryani')).toMatchObject({ kcal: 300 });
  });
  it('knows local names, plurals and small typos', () => {
    expect(parseFoodPhrase('3 chapathis')?.food.id).toBe('chapati');
    expect(parseFoodPhrase('2 idlys')?.food.id).toBe('idli');
    expect(parseFoodPhrase('thayir sadam')?.food.id).toBe('curd-rice');
    expect(parseFoodPhrase('meen kuzhambu')?.food.id).toBe('fish-curry');
    expect(parseFoodPhrase('2 boiled eggs')).toMatchObject({ kcal: 156 });
  });
  it('prefers the most specific food', () => {
    expect(parseFoodPhrase('masala dosa')?.food.id).toBe('masala-dosa');
    expect(parseFoodPhrase('chicken curry 1 cup')?.food.id).toBe('chicken-curry');
    expect(parseFoodPhrase('chicken biryani')?.food.id).toBe('chicken-biryani');
    expect(parseFoodPhrase('orange juice')?.food.id).toBe('juice');
    expect(parseFoodPhrase('egg whites 4')).toMatchObject({ kcal: 68 });
  });
  it('never guesses: unknown phrases are returned for the person to fill in', () => {
    const parsed = parseFoodText('2 idli, grandma special laddu, sambar');
    expect(parsed.items.map((item) => item.food.id)).toEqual(['idli', 'sambar']);
    expect(parsed.unknown).toEqual(['grandma special laddu']);
    expect(parsed.total).toMatchObject({ kcal: 246, protein: 10 });
  });
  it('counts tea or coffee with milk as one drink and reads water separately', () => {
    const parsed = parseFoodText('filter coffee with milk and sugar, 2 glasses of water');
    expect(parsed.items.map((item) => item.food.id)).toEqual(['coffee']);
    expect(parsed.waterMl).toBe(500);
    expect(parseWater('1.5 l water')).toBe(1500);
    expect(parseWater('coconut water')).toBeNull();
  });
  it('picks the meal from the foods and writes a short description', () => {
    const parsed = parseFoodText('2 dosa, chutney, coffee');
    expect(likelyMeal(parsed.items, 'Lunch')).toBe('Breakfast');
    expect(likelyMeal([], 'Dinner')).toBe('Dinner');
    expect(describeFoods(parseFoodText('2 idli, chicken breast 150 g').items)).toBe(
      '2 × Idli, Chicken breast (grilled) 150 g',
    );
  });
});
