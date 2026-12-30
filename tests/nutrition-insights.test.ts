import { describe, expect, it } from 'vitest';
import {
  buildNutritionInsights,
  compareEstimateToTargets,
  dailyMetricSeries,
  formatWaterGlasses,
  mealBreakdown,
  mealPlanDayEstimate,
  recentRepeatableEntries,
  scaleQuickFood,
  summarizeNutritionWindow,
  yesterdayFoodEntries,
} from '@/lib/nutrition-insights';
import { emptyWeek } from '@/lib/meal-plan';
import { mealAdherence, nutritionEntrySchema, type NutritionEntry } from '@/lib/nutrition';
import { QUICK_FOODS } from '@/lib/nutrition-foods';

const makeEntry = (
  overrides: Partial<NutritionEntry & { byCoach?: boolean }> = {},
): NutritionEntry & { byCoach?: boolean } => ({
  id: 'cfe62075-7d2f-4c59-b010-d83f8b9ed523',
  date: '2026-12-30',
  meal: 'Breakfast',
  description: 'Idli and sambar',
  calories: 220,
  protein: 7,
  carbs: 42,
  fat: 2,
  waterMl: 0,
  ...overrides,
});

const days = [
  '2026-12-24',
  '2026-12-25',
  '2026-12-26',
  '2026-12-27',
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
];

describe('nutrition insights helpers', () => {
  it('distinguishes unlogged days and null nutrition from explicit zeros', () => {
    const entries = [
      makeEntry({ id: '1', date: '2026-12-29', calories: 0, protein: 0, waterMl: 500 }),
      makeEntry({ id: '2', date: '2026-12-30', calories: null, protein: null, waterMl: 0 }),
      makeEntry({
        id: '3',
        date: '2026-12-30',
        meal: 'Water',
        description: 'Water 250 ml',
        calories: null,
        protein: null,
        carbs: null,
        fat: null,
        waterMl: 250,
      }),
    ];
    const series = dailyMetricSeries(entries, days);
    const dec29 = series.find((d) => d.date === '2026-12-29')!;
    const dec30 = series.find((d) => d.date === '2026-12-30')!;
    expect(dec29.kcalKnown).toBe(1);
    expect(dec29.missingCalories).toBe(0);
    expect(dec30.kcalKnown).toBe(0);
    expect(dec30.missingCalories).toBe(1);
    expect(dec30.waterMl).toBe(250);

    const summary = summarizeNutritionWindow({
      series,
      profile: { calories: 2000, protein: 100, waterMl: 2000 },
      today: '2026-12-30',
      allEntries: entries,
    });
    expect(summary.loggedDays).toBe(2);
    expect(summary.avgKcal).toBe(0);
    expect(summary.avgProtein).toBe(0);
    expect(summary.avgWaterMl).toBe(375);
    expect(summary.incompleteFoodEntries).toBe(1);
  });

  it('builds meal breakdowns and repeatable food lists excluding plain water', () => {
    const entries = [
      makeEntry({ id: '1', date: '2026-12-28', meal: 'Lunch', description: 'Sambar rice' }),
      makeEntry({ id: '2', date: '2026-12-29', meal: 'Lunch', description: 'sambar rice' }),
      makeEntry({ id: '3', date: '2026-12-29', meal: 'Breakfast', description: 'Oats' }),
      makeEntry({
        id: '4',
        date: '2026-12-29',
        meal: 'Water',
        description: 'Water 500 ml',
        calories: null,
        protein: null,
        carbs: null,
        fat: null,
        waterMl: 500,
      }),
      makeEntry({ id: '5', date: '2026-12-30', meal: 'Breakfast', description: 'Dosa' }),
    ];
    expect(yesterdayFoodEntries(entries, '2026-12-30').map((e) => e.description)).toEqual([
      'Oats',
      'sambar rice',
    ]);
    const recent = recentRepeatableEntries(entries, '2026-12-30');
    expect(recent.map((e) => e.id)).toEqual(['2', '3']);

    const breakdown = mealBreakdown(entries.filter((e) => e.date === '2026-12-29'));
    expect(breakdown.find((row) => row.meal === 'Water')?.waterMl).toBe(500);
    expect(breakdown.find((row) => row.meal === 'Breakfast')?.entries).toBe(1);
    expect(formatWaterGlasses(500)).toBe('2 glasses');
    expect(formatWaterGlasses(250)).toBe('1 glass');
  });

  it('scales quick-add foods into schema-valid values', () => {
    const shake = QUICK_FOODS.find((f) => f.id === 'shake')!;
    const scaled = scaleQuickFood(shake, 1.5);
    expect(scaled.calories).toBe(Math.round(shake.calories * 1.5));
    expect(scaled.waterMl).toBe(450);
    expect(
      nutritionEntrySchema.safeParse({
        id: '6f1c2c1e-1b7c-4d7a-9a59-3b7b6d1f0a11',
        date: '2026-12-30',
        meal: scaled.meal,
        description: scaled.name,
        calories: scaled.calories,
        protein: scaled.protein,
        carbs: scaled.carbs,
        fat: scaled.fat,
        waterMl: scaled.waterMl ?? 0,
      }).success,
    ).toBe(true);
  });

  it('estimates daily meal plans honestly when custom dishes are present', () => {
    const day = emptyWeek()[0]!;
    day.Breakfast = '2 idli, 1 cup sambar';
    day.Lunch = 'Grandma secret curry';
    const est = mealPlanDayEstimate(day);
    expect(est.plannedCount).toBe(2);
    expect(est.estimatedCount).toBe(1);
    expect(est.hasUnknown).toBe(true);
    expect(est.kcal).toBeGreaterThan(0);
    expect(est.split).not.toBeNull();
  });

  it('surfaces honest, role-aware insights including missing data and changed plans', () => {
    const week = emptyWeek();
    week[2]!.Breakfast = '2 idli, 1 cup sambar'; // 2026-12-30 is Wednesday (2)
    const adherence = mealAdherence(
      week,
      [
        {
          id: 'c1',
          date: '2026-12-30',
          slot: 'Breakfast',
          meal: '1 dosa, 1 cup sambar',
          createdAt: '2026-12-30T03:00:00.000Z',
        },
      ],
      days,
    );
    const dayEntries = [
      makeEntry({ id: '1', calories: null, protein: 20, byCoach: true }),
      makeEntry({ id: '2', calories: 500, protein: 40, waterMl: 500 }),
    ];
    const series = dailyMetricSeries(dayEntries, days, adherence);
    const summary = summarizeNutritionWindow({
      series,
      profile: { calories: 2000, protein: 120, waterMl: 2000 },
      today: '2026-12-30',
      allEntries: dayEntries,
    });
    const traineeInsights = buildNutritionInsights({
      own: true,
      date: '2026-12-30',
      today: '2026-12-30',
      dayEntries,
      profile: { calories: 2000, protein: 120, waterMl: 2000 },
      summary,
      adherence,
      burnedKcal: 380,
    });
    expect(traineeInsights.length).toBeLessThanOrEqual(4);
    expect(traineeInsights.map((i) => i.id)).toContain('missing-data');
    expect(traineeInsights.map((i) => i.id)).toContain('plan-changed');
    expect(traineeInsights.map((i) => i.id)).toContain('protein-remaining');
    expect(traineeInsights.map((i) => i.id)).toContain('training-fuel');

    const coachInsights = buildNutritionInsights({
      own: false,
      date: '2026-12-30',
      today: '2026-12-30',
      dayEntries,
      profile: { calories: 2000, protein: 120, waterMl: 2000 },
      summary,
      adherence,
    });
    expect(coachInsights.find((i) => i.id === 'plan-changed')?.detail).toContain('Awaiting member');
    expect(coachInsights.find((i) => i.id === 'missing-data')?.detail).toContain('Member has');
  });

  it('compares meal-plan estimates to targets only when foods are estimable', () => {
    const unknownDay = emptyWeek()[0]!;
    unknownDay.Lunch = 'Grandma secret casserole';
    const unknownEst = mealPlanDayEstimate(unknownDay);
    expect(unknownEst.estimatedCount).toBe(0);
    expect(compareEstimateToTargets(unknownEst, { calories: 2000, protein: 100 })).toEqual({
      kcal: null,
      protein: null,
      hasAny: false,
    });

    const knownDay = emptyWeek()[0]!;
    knownDay.Breakfast = '2 idli, 1 cup sambar';
    const knownEst = mealPlanDayEstimate(knownDay);
    const cmp = compareEstimateToTargets(knownEst, { calories: 2000, protein: null });
    expect(cmp.hasAny).toBe(true);
    expect(cmp.kcal?.target).toBe(2000);
    expect(cmp.kcal?.estimated).toBe(knownEst.kcal);
    expect(cmp.kcal?.diff).toBe(knownEst.kcal - 2000);
    expect(cmp.protein).toBeNull();

    expect(compareEstimateToTargets(knownEst, null)).toEqual({
      kcal: null,
      protein: null,
      hasAny: false,
    });
  });
});
