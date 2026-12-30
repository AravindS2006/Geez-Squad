import { photoSuggestions } from '@/lib/meal-photo';
import { expect, it } from 'vitest';
import { emptyWeek, mealIdeas, mealShopping } from '@/lib/meal-plan';
import { parseFoodText } from '@/lib/food-model';
import {
  DEFAULT_MEAL_TIMES,
  MEAL_TEMPLATES,
  applyMealTemplate,
  copyMealDay,
  fillDefaultMealTimes,
  mealAdherence,
  mealDaySchema,
  mealTimeSchema,
  mealWeekSchema,
  normalizeMealWeek,
  nutritionCommandSchema,
  parseStoredMealWeek,
  plannedMealForDate,
  setMealSlotTime,
  sortedTimedSlots,
} from '@/lib/nutrition';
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

it('validates optional meal times and preserves plain meal weeks', () => {
  const week = emptyWeek();
  week[0].Breakfast = '2 idli, 1 cup sambar';
  expect(normalizeMealWeek(week)).toEqual(week);
  expect(mealDaySchema.parse(week[0])).not.toHaveProperty('times');
  for (const valid of ['00:00', '08:00', '16:30', '23:59'])
    expect(mealTimeSchema.safeParse(valid).success).toBe(true);
  for (const invalid of ['8:00', '24:00', '12:60', '', '08:00:00', 'noon'])
    expect(mealTimeSchema.safeParse(invalid).success).toBe(false);
  expect(
    mealDaySchema.safeParse({ ...week[0], times: { Breakfast: '08:00', Water: '09:00' } }).success,
  ).toBe(false);
  const timed = setMealSlotTime(week[0], 'Breakfast', '07:30');
  expect(timed.times).toEqual({ Breakfast: '07:30' });
  expect(setMealSlotTime(timed, 'Breakfast', '')).not.toHaveProperty('times');
  const filled = fillDefaultMealTimes(timed);
  expect(filled.times).toEqual({
    ...DEFAULT_MEAL_TIMES,
    Breakfast: '07:30',
  });
  expect(
    sortedTimedSlots(setMealSlotTime(setMealSlotTime(week[0], 'Snack', '11:00'), 'Lunch', '14:00')),
  ).toEqual([
    { slot: 'Snack', time: '11:00' },
    { slot: 'Lunch', time: '14:00' },
  ]);
  expect(parseStoredMealWeek({ invalid: true })).toBeNull();
});

it('backs every reusable template with catalogue-estimable meals and valid times', () => {
  for (const template of MEAL_TEMPLATES) {
    for (const line of Object.values(template.meals)) {
      const parsed = parseFoodText(line);
      expect(parsed.unknown, `${template.id}: ${line}`).toEqual([]);
      expect(parsed.total.kcal).toBeGreaterThan(0);
    }
    for (const time of Object.values(template.times)) {
      expect(mealTimeSchema.safeParse(time).success).toBe(true);
    }
  }
  const base = emptyWeek();
  const weekdays = applyMealTemplate(base, MEAL_TEMPLATES[0]!, 'weekdays', 2);
  expect(weekdays[0].Breakfast).toBe(MEAL_TEMPLATES[0]!.meals.Breakfast);
  expect(weekdays[4].Dinner).toBe(MEAL_TEMPLATES[0]!.meals.Dinner);
  expect(weekdays[5].Breakfast).toBe('');
  expect(weekdays[0].times).not.toBe(weekdays[1].times);
  expect(base[0].Breakfast).toBe('');

  const weekend = copyMealDay(weekdays, 0, 'weekend');
  expect(weekend[5]).toEqual(weekdays[0]);
  expect(weekend[6].times).not.toBe(weekdays[0].times);
});

it('computes reported adherence accurately and separates changed plans', () => {
  const days = [
    '2026-12-24', // Thu (3)
    '2026-12-25', // Fri (4)
    '2026-12-26', // Sat (5)
    '2026-12-27', // Sun (6)
    '2026-12-28', // Mon (0)
    '2026-12-29', // Tue (1)
    '2026-12-30', // Wed (2)
  ];
  const empty = mealAdherence(null, [], days);
  expect(empty.planned).toBe(0);
  expect(empty.confirmed).toBe(0);
  expect(empty.percent).toBeNull();

  const week = emptyWeek();
  week[0].Breakfast = '2 idli, 1 cup sambar';
  week[0].Lunch = '1 cup curd rice, 1 cup chana';
  week[2].Dinner = '2 chapati, 100 g paneer';
  expect(plannedMealForDate(week, '2026-12-28', 'Breakfast')).toBe('2 idli, 1 cup sambar');
  const summary = mealAdherence(
    week,
    [
      {
        id: 'c1',
        date: '2026-12-28',
        slot: 'Breakfast',
        meal: '2 idli, 1 cup sambar',
        createdAt: '2026-12-28T03:00:00.000Z',
      },
      {
        id: 'c2',
        date: '2026-12-28',
        slot: 'Lunch',
        meal: '1 dosa, 1 cup sambar',
        createdAt: '2026-12-28T08:00:00.000Z',
      },
      {
        id: 'c3',
        date: '2026-12-29',
        slot: 'Snack',
        meal: '1 cup sundal',
        createdAt: '2026-12-29T11:00:00.000Z',
      },
    ],
    days,
  );
  expect(summary.planned).toBe(3);
  expect(summary.confirmed).toBe(1);
  expect(summary.changedAfterConfirm).toBe(1);
  expect(summary.percent).toBe(33);
  const mon = summary.days.find((d) => d.date === '2026-12-28')!;
  expect(mon.slots.Breakfast.status).toBe('confirmed');
  expect(mon.slots.Lunch.status).toBe('planChanged');
  const tue = summary.days.find((d) => d.date === '2026-12-29')!;
  expect(tue.slots.Snack.status).toBe('empty');
  expect(tue.slots.Snack.confirmation?.meal).toBe('1 cup sundal');
});

it('strictly validates confirmMeal and unconfirmMeal commands', () => {
  expect(
    nutritionCommandSchema.safeParse({
      action: 'confirmMeal',
      date: '2026-12-30',
      slot: 'Breakfast',
      meal: '  2 idli, 1 cup sambar  ',
    }),
  ).toMatchObject({
    success: true,
    data: { meal: '2 idli, 1 cup sambar' },
  });
  expect(
    nutritionCommandSchema.safeParse({
      action: 'confirmMeal',
      userId: 'other-user',
      date: '2026-12-30',
      slot: 'Breakfast',
      meal: '2 idli, 1 cup sambar',
    }).success,
  ).toBe(false);
  expect(
    nutritionCommandSchema.safeParse({
      action: 'confirmMeal',
      date: '2026-12-30',
      slot: 'Water',
      meal: 'Water 250 ml',
    }).success,
  ).toBe(false);
  expect(
    nutritionCommandSchema.safeParse({
      action: 'unconfirmMeal',
      userId: 'other-user',
      date: '2026-12-30',
      slot: 'Breakfast',
    }).success,
  ).toBe(false);
  expect(
    nutritionCommandSchema.safeParse({
      action: 'unconfirmMeal',
      date: '2026-02-30',
      slot: 'Breakfast',
    }).success,
  ).toBe(false);
});
