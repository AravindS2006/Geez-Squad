import { describe, expect, it } from 'vitest';
import {
  bmi,
  bmr,
  bodyFatNavy,
  energyPlan,
  heartRateZones,
  idealWeight,
  mobilityRoutine,
  oneRepMax,
  selfScreenResult,
  toCm,
  toKg,
  waistToHeight,
  waterIntake,
  workoutPlan,
} from '@/lib/fitness-tools';
import { MOBILITY_TESTS } from '@/lib/studio-floor';

describe('body measures', () => {
  it('computes BMI with WHO and Asia-Pacific cut-offs', () => {
    const who = bmi(170, 70)!;
    expect(who.value).toBe(24.2);
    expect(who.band).toBe('healthy');
    expect(bmi(170, 70, true)!.band).toBe('over');
    expect(who.healthyMinKg).toBe(53.5);
    expect(bmi(90, 70)).toBeNull();
  });
  it('uses Mifflin–St Jeor and builds a macro plan that adds up', () => {
    expect(bmr('male', 30, 180, 80)).toBe(1780);
    expect(bmr('female', 30, 165, 60)).toBe(1320);
    const plan = energyPlan({
      sex: 'male',
      age: 30,
      heightCm: 180,
      weightKg: 80,
      activity: 'moderate',
      goal: 'lose',
    })!;
    expect(plan.maintenance).toBe(2759);
    expect(plan.target).toBe(2350);
    expect(plan.macros.proteinG).toBe(160);
    const kcal = plan.macros.proteinG * 4 + plan.macros.fatG * 9 + plan.macros.carbsG * 4;
    expect(Math.abs(kcal - plan.target)).toBeLessThan(10);
    expect(plan.weeklyKg).toBeLessThan(0);
  });
  it('estimates body fat with the US Navy method', () => {
    const male = bodyFatNavy({ sex: 'male', heightCm: 178, neckCm: 38, waistCm: 86 })!;
    expect(male.percent).toBeGreaterThan(16.5);
    expect(male.percent).toBeLessThan(18);
    expect(male.band).toBe('Fit');
    expect(bodyFatNavy({ sex: 'female', heightCm: 165, neckCm: 32, waistCm: 75 })).toBeNull();
    const female = bodyFatNavy({
      sex: 'female',
      heightCm: 165,
      neckCm: 32,
      waistCm: 75,
      hipCm: 98,
    })!;
    expect(female.percent).toBeGreaterThan(25);
    expect(female.percent).toBeLessThan(32);
  });
  it('gives ideal weight and waist-to-height', () => {
    expect(idealWeight('male', 180)!.devine).toBe(75);
    expect(waistToHeight(80, 170)).toMatchObject({
      ratio: 0.47,
      band: 'Healthy',
      targetWaistCm: 85,
    });
  });
  it('converts imperial input', () => {
    expect(toKg(154.32, 'imperial')).toBeCloseTo(70, 1);
    expect(toCm(70, 'imperial')).toBeCloseTo(177.8, 1);
  });
});

describe('performance', () => {
  it('uses Tanaka max and Karvonen zones when a resting rate is given', () => {
    const plain = heartRateZones(40)!;
    expect(plain.max).toBe(180);
    expect(plain.zones[0]).toMatchObject({ from: 90, to: 108 });
    const reserve = heartRateZones(40, 60)!;
    expect(reserve.method).toBe('karvonen');
    expect(reserve.zones[1]).toMatchObject({ from: 132, to: 144 });
  });
  it('averages Epley and Brzycki for a one-rep max', () => {
    expect(oneRepMax(100, 5)!.max).toBe(114.6);
    expect(oneRepMax(100, 1)!.max).toBe(100);
    expect(oneRepMax(100, 20)).toBeNull();
    expect(oneRepMax(100, 5)!.table[0]).toMatchObject({ percent: 95, load: 110 });
  });
  it('adds training and heat to water needs', () => {
    expect(waterIntake(70, 60, true)).toEqual({ litres: 4, glasses: 16 });
    expect(waterIntake(70, 0, false)!.litres).toBe(2.5);
  });
});

describe('mobility self-screen', () => {
  const all = (score: number) => Object.fromEntries(MOBILITY_TESTS.map((test) => [test.id, score]));
  it('waits for every test, then scores on the studio scale', () => {
    expect(selfScreenResult({ deepSquat: 3 })).toBeNull();
    expect(selfScreenResult(all(3))!.percent).toBe(100);
    const mixed = selfScreenResult({ ...all(2), ankleWall: 1, toeTouch: 0 })!;
    expect(mixed.percent).toBe(Math.round((9 / 18) * 100));
    expect(mixed.painful.map((test) => test.id)).toEqual(['toeTouch']);
    expect(mixed.focus[0].id).toBe('toeTouch');
  });
});

describe('planners', () => {
  it('lays out a week with the chosen number of training days', () => {
    const week = workoutPlan({
      goal: 'muscle',
      days: 3,
      equipment: 'dumbbells',
      level: 'beginner',
      minutes: 45,
    });
    expect(week).toHaveLength(7);
    expect(week.filter((day) => !day.rest)).toHaveLength(3);
    const first = week.find((day) => !day.rest)!;
    expect(first.blocks.every((block) => block.sets === 3)).toBe(true);
    expect(first.blocks[0].exercise).toBe('Goblet squat');
    expect(first.warmup).toMatch(/mobility/i);
  });
  it('fits a mobility routine inside the time asked', () => {
    const routine = mobilityRoutine(['ankles', 'hips'], 8);
    expect(routine.seconds).toBeLessThanOrEqual(8 * 60);
    expect(routine.drills.at(-1)!.name).toBe('Box breathing');
    expect(new Set(routine.drills.slice(0, 2).map((drill) => drill.area))).toEqual(
      new Set(['ankles', 'hips']),
    );
  });
});
