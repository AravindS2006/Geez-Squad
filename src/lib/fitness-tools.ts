/**
 * The landing page's Fitness Lab: calculators, the visitor's self-scored mobility screen and
 * two planners. Pure and unit tested; every result is an estimate for a coaching conversation,
 * not a medical measure. Formulas are the standard published ones, named beside each function.
 */
import {
  ACTIVITY_FACTORS,
  GOAL_ADJUST,
  type ActivityLevel,
  type CalorieGoal,
  type Sex,
} from './calorie-math';
import { MOBILITY_TESTS, type MobilityScores, type MobilityTestId } from './studio-floor';

export type { ActivityLevel, CalorieGoal, Sex } from './calorie-math';

const round = (value: number, places = 0) => {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
};
const finite = (...values: number[]) => values.every((value) => Number.isFinite(value));

// ---------- Units ----------

export type UnitSystem = 'metric' | 'imperial';
export const LB_PER_KG = 2.20462;
export const CM_PER_IN = 2.54;
export const toKg = (value: number, units: UnitSystem) =>
  units === 'metric' ? value : value / LB_PER_KG;
export const toCm = (value: number, units: UnitSystem) =>
  units === 'metric' ? value : value * CM_PER_IN;
export const fromKg = (kg: number, units: UnitSystem) => (units === 'metric' ? kg : kg * LB_PER_KG);

/** Plausible adult ranges; outside them a calculator shows a prompt instead of a number. */
export const RANGES = {
  age: [16, 90],
  heightCm: [120, 230],
  weightKg: [30, 250],
  neckCm: [20, 70],
  waistCm: [45, 200],
  hipCm: [55, 200],
  restingHr: [35, 110],
} as const;
export const inRange = (value: number, [min, max]: readonly [number, number]) =>
  Number.isFinite(value) && value >= min && value <= max;

// ---------- Body mass index ----------

export type BmiBand = 'under' | 'healthy' | 'over' | 'obese';
export const BMI_LABEL: Record<BmiBand, string> = {
  under: 'Underweight',
  healthy: 'Healthy range',
  over: 'Overweight',
  obese: 'Obese range',
};

/**
 * BMI = kg / m². Cut-offs: WHO (18.5 / 25 / 30), or the lower WHO Asia-Pacific cut-offs
 * (18.5 / 23 / 25) that Indian guidelines use for South Asian adults.
 */
export function bmi(heightCm: number, weightKg: number, asian = false) {
  if (!inRange(heightCm, RANGES.heightCm) || !inRange(weightKg, RANGES.weightKg)) return null;
  const value = weightKg / (heightCm / 100) ** 2;
  const [over, obese] = asian ? [23, 25] : [25, 30];
  const band: BmiBand =
    value < 18.5 ? 'under' : value < over ? 'healthy' : value < obese ? 'over' : 'obese';
  const metres = heightCm / 100;
  return {
    value: round(value, 1),
    band,
    label: BMI_LABEL[band],
    healthyMinKg: round(18.5 * metres ** 2, 1),
    healthyMaxKg: round((over - 0.1) * metres ** 2, 1),
    /** Where the value sits on a 15–40 scale (0..1), for the gauge. */
    position: Math.min(1, Math.max(0, (value - 15) / 25)),
    cutoffs: { over, obese },
  };
}

// ---------- Energy and macros ----------

/** Mifflin–St Jeor resting energy (kcal/day). */
export function bmr(sex: Sex, age: number, heightCm: number, weightKg: number) {
  if (!inRange(age, RANGES.age) || !inRange(heightCm, RANGES.heightCm)) return null;
  if (!inRange(weightKg, RANGES.weightKg)) return null;
  return Math.round(10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'male' ? 5 : -161));
}

/** Protein per kg of body weight by goal (sports-nutrition consensus range 1.6–2.2 g/kg). */
export const PROTEIN_PER_KG: Record<CalorieGoal, number> = { lose: 2, maintain: 1.6, gain: 1.8 };

export function energyPlan(input: {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  activity: ActivityLevel;
  goal: CalorieGoal;
}) {
  const rest = bmr(input.sex, input.age, input.heightCm, input.weightKg);
  if (rest === null) return null;
  const maintenance = Math.round(rest * ACTIVITY_FACTORS[input.activity].factor);
  const target = Math.max(
    1200,
    Math.round((maintenance * GOAL_ADJUST[input.goal].factor) / 10) * 10,
  );
  const proteinG = Math.round(PROTEIN_PER_KG[input.goal] * input.weightKg);
  const fatG = Math.round((target * 0.25) / 9);
  const carbsG = Math.max(0, Math.round((target - proteinG * 4 - fatG * 9) / 4));
  return {
    bmr: rest,
    maintenance,
    target,
    macros: { proteinG, fatG, carbsG },
    /** Share of the target from each macro (sums to about 1). */
    split: {
      protein: (proteinG * 4) / target,
      fat: (fatG * 9) / target,
      carbs: (carbsG * 4) / target,
    },
    /** Weekly change in kg at the target, from 7,700 kcal per kg of body fat. */
    weeklyKg: round(((target - maintenance) * 7) / 7700, 2),
  };
}

// ---------- Body fat ----------

/**
 * US Navy circumference method (Hodgdon & Beckett), metric form. Men: waist at the navel and
 * neck; women add the hips at their widest.
 */
export function bodyFatNavy(input: {
  sex: Sex;
  heightCm: number;
  neckCm: number;
  waistCm: number;
  hipCm?: number;
}) {
  const { sex, heightCm, neckCm, waistCm } = input;
  const hipCm = input.hipCm ?? 0;
  if (!inRange(heightCm, RANGES.heightCm) || !inRange(neckCm, RANGES.neckCm)) return null;
  if (!inRange(waistCm, RANGES.waistCm)) return null;
  if (sex === 'female' && !inRange(hipCm, RANGES.hipCm)) return null;
  const girth = sex === 'male' ? waistCm - neckCm : waistCm + hipCm - neckCm;
  if (girth <= 0) return null;
  const density =
    sex === 'male'
      ? 1.0324 - 0.19077 * Math.log10(girth) + 0.15456 * Math.log10(heightCm)
      : 1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(heightCm);
  const percent = 495 / density - 450;
  if (!finite(percent) || percent < 2 || percent > 60) return null;
  return { percent: round(percent, 1), band: bodyFatBand(sex, percent) };
}

/** American Council on Exercise categories. */
export function bodyFatBand(sex: Sex, percent: number) {
  const cuts = sex === 'male' ? [6, 14, 18, 25] : [14, 21, 25, 32];
  const labels = ['Essential', 'Athletic', 'Fit', 'Average', 'Above average'];
  const index = cuts.findIndex((cut) => percent < cut);
  return labels[index === -1 ? 4 : index];
}

// ---------- Ideal weight ----------

/** Devine, Robinson and Miller formulas (from height over 5 ft), with their average. */
export function idealWeight(sex: Sex, heightCm: number) {
  if (!inRange(heightCm, RANGES.heightCm)) return null;
  const inchesOver5ft = Math.max(0, heightCm / CM_PER_IN - 60);
  const male = sex === 'male';
  const formulas = {
    devine: (male ? 50 : 45.5) + 2.3 * inchesOver5ft,
    robinson: (male ? 52 : 49) + (male ? 1.9 : 1.7) * inchesOver5ft,
    miller: (male ? 56.2 : 53.1) + (male ? 1.41 : 1.36) * inchesOver5ft,
  };
  const values = Object.values(formulas);
  return {
    devine: round(formulas.devine, 1),
    robinson: round(formulas.robinson, 1),
    miller: round(formulas.miller, 1),
    average: round(values.reduce((sum, value) => sum + value, 0) / values.length, 1),
  };
}

/** Waist-to-height ratio: under 0.5 is the widely used "keep your waist under half your height". */
export function waistToHeight(waistCm: number, heightCm: number) {
  if (!inRange(waistCm, RANGES.waistCm) || !inRange(heightCm, RANGES.heightCm)) return null;
  const ratio = waistCm / heightCm;
  const band =
    ratio < 0.4
      ? 'Very slim'
      : ratio < 0.5
        ? 'Healthy'
        : ratio < 0.6
          ? 'Increased risk'
          : 'High risk';
  return { ratio: round(ratio, 2), band, targetWaistCm: Math.round(heightCm * 0.5) };
}

// ---------- Water ----------

/**
 * Daily water: 35 ml per kg, plus 500 ml per 30 minutes of training, plus 500 ml in hot
 * weather (Chennai, Dubai summers). Litres, to one decimal.
 */
export function waterIntake(weightKg: number, trainingMinutes: number, hot: boolean) {
  if (!inRange(weightKg, RANGES.weightKg) || !(trainingMinutes >= 0)) return null;
  const ml = weightKg * 35 + (Math.min(trainingMinutes, 240) / 30) * 500 + (hot ? 500 : 0);
  const litres = round(ml / 1000, 1);
  return { litres, glasses: Math.round(ml / 250) };
}

// ---------- Heart-rate zones ----------

export const HR_ZONES = [
  { id: 1, name: 'Recovery', low: 0.5, high: 0.6, feel: 'Easy chat pace, warm-ups and cool-downs' },
  { id: 2, name: 'Fat-burn base', low: 0.6, high: 0.7, feel: 'Steady, can talk in sentences' },
  { id: 3, name: 'Aerobic', low: 0.7, high: 0.8, feel: 'Comfortably hard, short phrases' },
  { id: 4, name: 'Threshold', low: 0.8, high: 0.9, feel: 'Hard, a few words at a time' },
  { id: 5, name: 'Max effort', low: 0.9, high: 1, feel: 'All-out sprints, seconds at a time' },
] as const;

/**
 * Maximum heart rate by Tanaka (208 − 0.7 × age). With a resting rate the zones use the
 * Karvonen heart-rate-reserve method; without one, plain percentages of the maximum.
 */
export function heartRateZones(age: number, restingHr?: number) {
  if (!inRange(age, RANGES.age)) return null;
  const max = Math.round(208 - 0.7 * age);
  const rest = restingHr !== undefined && inRange(restingHr, RANGES.restingHr) ? restingHr : null;
  const at = (share: number) =>
    Math.round(rest === null ? max * share : rest + (max - rest) * share);
  return {
    max,
    method: rest === null ? ('percent' as const) : ('karvonen' as const),
    zones: HR_ZONES.map((zone) => ({ ...zone, from: at(zone.low), to: at(zone.high) })),
  };
}

// ---------- Strength ----------

/** One-rep max: the average of Epley and Brzycki, valid for 1–12 reps. */
export function oneRepMax(weight: number, reps: number) {
  if (!(weight > 0) || !(weight <= 500) || !Number.isInteger(reps) || reps < 1 || reps > 12)
    return null;
  if (reps === 1) return { max: round(weight, 1), table: percentTable(weight) };
  const epley = weight * (1 + reps / 30);
  const brzycki = (weight * 36) / (37 - reps);
  const max = round((epley + brzycki) / 2, 1);
  return { max, table: percentTable(max) };
}

/** Training loads from a one-rep max, with the reps each percentage usually allows. */
export function percentTable(max: number) {
  return [
    { percent: 95, reps: 2 },
    { percent: 90, reps: 4 },
    { percent: 85, reps: 6 },
    { percent: 80, reps: 8 },
    { percent: 75, reps: 10 },
    { percent: 70, reps: 12 },
    { percent: 60, reps: 15 },
  ].map((row) => ({ ...row, load: round((max * row.percent) / 100 / 2.5) * 2.5 }));
}

// ---------- Mobility self-screen ----------

/** How a visitor runs each studio test at home, with what to look for. */
export const SELF_SCREEN: Record<
  MobilityTestId,
  { setup: string; steps: string[]; cue: string; drills: string[] }
> = {
  deepSquat: {
    setup: 'Feet shoulder-width, toes slightly out, arms straight overhead.',
    steps: [
      'Sit down as low as you can, slowly.',
      'Keep your arms up and chest tall.',
      'Hold 3 seconds at the bottom.',
    ],
    cue: 'Watch your heels and how deep your hips go.',
    drills: ['Goblet squat hold', 'Wall ankle rocks', 'Frog stretch'],
  },
  toeTouch: {
    setup: 'Stand tall, feet together, knees straight but not locked.',
    steps: [
      'Breathe out and fold forward from the hips.',
      'Let your head and arms hang.',
      'Reach as far as is comfortable.',
    ],
    cue: 'Note where your fingertips land.',
    drills: ['Hamstring floss', 'Jefferson curl (light)', 'Elevated toe-touch'],
  },
  shoulderReach: {
    setup: 'Stand tall. Make two fists with thumbs inside.',
    steps: [
      'Reach one fist over the shoulder, down your back.',
      'Reach the other up from below, behind your back.',
      'Try to bring the fists together, then switch sides.',
    ],
    cue: 'Measure the gap between your fists on your tighter side.',
    drills: ['Wall slides', 'Sleeper stretch', 'Thread the needle'],
  },
  hipSwitch: {
    setup: 'Sit on the floor, both knees bent at 90°, one leg in front and one to the side.',
    steps: [
      'Sit tall with your hands off the floor if you can.',
      'Swing both knees to the other side.',
      'Repeat 5 times each way.',
    ],
    cue: 'Can you switch without leaning back on your hands?',
    drills: ['90/90 switches', 'Pigeon stretch', 'Hip CARs'],
  },
  ankleWall: {
    setup: 'Face a wall in a half-kneel, front toes a few cm from the wall.',
    steps: [
      'Push the front knee forward to touch the wall, heel down.',
      'Slide the foot back until the heel just starts to lift.',
      'Measure from your big toe to the wall. Test both sides.',
    ],
    cue: 'Use the shorter side.',
    drills: ['Knee-to-wall rocks', 'Calf stretch on a step', 'Banded ankle glides'],
  },
  thoracic: {
    setup: 'Lie on your side, knees bent to 90°, arms straight in front together.',
    steps: [
      'Keep your knees together and on the floor.',
      'Open the top arm across and turn your chest to the ceiling.',
      'Note the angle your arm reaches.',
    ],
    cue: 'Flat on the floor is 90°; straight up is 0°.',
    drills: ['Open books', 'Quadruped T-spine rotations', 'Foam-roller extensions'],
  },
};

export type MobilityAnswers = Partial<Record<MobilityTestId, number>>;

/**
 * The visitor's screen result on the studio's own scale (each test 0–3, as a percentage), so
 * the number means the same as the coach-scored screen on day one.
 */
export function selfScreenResult(answers: MobilityAnswers) {
  const answered = MOBILITY_TESTS.filter((test) => answers[test.id] !== undefined);
  if (answered.length < MOBILITY_TESTS.length) return null;
  const scores = Object.fromEntries(
    MOBILITY_TESTS.map((test) => [test.id, answers[test.id] ?? 0]),
  ) as MobilityScores;
  const painful = MOBILITY_TESTS.filter((test) => scores[test.id] === 0);
  const total = MOBILITY_TESTS.reduce((sum, test) => sum + scores[test.id], 0);
  const percent = Math.round((total / (MOBILITY_TESTS.length * 3)) * 100);
  const focus = [...MOBILITY_TESTS]
    .filter((test) => scores[test.id] < 3)
    .sort((a, b) => scores[a.id] - scores[b.id])
    .slice(0, 3);
  return { scores, percent, painful, focus };
}

// ---------- Planners ----------

export type TrainingGoal = 'fat-loss' | 'muscle' | 'strength' | 'mobility' | 'fitness';
export type Equipment = 'none' | 'dumbbells' | 'gym';
export type Level = 'beginner' | 'intermediate' | 'advanced';

export const GOAL_LABEL: Record<TrainingGoal, string> = {
  'fat-loss': 'Lose fat',
  muscle: 'Build muscle',
  strength: 'Get stronger',
  mobility: 'Move better',
  fitness: 'All-round fitness',
};
export const EQUIPMENT_LABEL: Record<Equipment, string> = {
  none: 'No equipment',
  dumbbells: 'Dumbbells',
  gym: 'Full gym',
};
export const LEVEL_LABEL: Record<Level, string> = {
  beginner: 'New to training',
  intermediate: 'Training 6+ months',
  advanced: 'Training 2+ years',
};

type Pattern = 'squat' | 'hinge' | 'push' | 'pull' | 'lunge' | 'core' | 'carry' | 'conditioning';
const EXERCISES: Record<Pattern, Record<Equipment, string>> = {
  squat: { none: 'Tempo bodyweight squat', dumbbells: 'Goblet squat', gym: 'Back squat' },
  hinge: {
    none: 'Single-leg hip hinge',
    dumbbells: 'Dumbbell Romanian deadlift',
    gym: 'Trap-bar deadlift',
  },
  push: { none: 'Push-up', dumbbells: 'Dumbbell floor press', gym: 'Bench press' },
  pull: { none: 'Towel door row', dumbbells: 'One-arm dumbbell row', gym: 'Lat pulldown' },
  lunge: { none: 'Reverse lunge', dumbbells: 'Dumbbell split squat', gym: 'Walking lunge' },
  core: { none: 'Dead bug', dumbbells: 'Dumbbell side plank reach', gym: 'Cable pallof press' },
  carry: { none: 'Bear crawl', dumbbells: 'Farmer carry', gym: 'Kettlebell farmer carry' },
  conditioning: {
    none: 'Burpee intervals',
    dumbbells: 'Dumbbell thruster intervals',
    gym: 'Rower intervals',
  },
};

const DAY_TEMPLATES: Record<number, { name: string; patterns: Pattern[] }[]> = {
  2: [
    { name: 'Full body A', patterns: ['squat', 'push', 'pull', 'core'] },
    { name: 'Full body B', patterns: ['hinge', 'lunge', 'pull', 'carry'] },
  ],
  3: [
    { name: 'Full body A', patterns: ['squat', 'push', 'pull', 'core'] },
    { name: 'Full body B', patterns: ['hinge', 'lunge', 'push', 'carry'] },
    { name: 'Full body C', patterns: ['squat', 'pull', 'conditioning', 'core'] },
  ],
  4: [
    { name: 'Lower body', patterns: ['squat', 'hinge', 'lunge', 'core'] },
    { name: 'Upper body', patterns: ['push', 'pull', 'push', 'carry'] },
    { name: 'Lower body + engine', patterns: ['hinge', 'lunge', 'conditioning', 'core'] },
    { name: 'Upper body + engine', patterns: ['pull', 'push', 'conditioning', 'carry'] },
  ],
  5: [
    { name: 'Lower strength', patterns: ['squat', 'hinge', 'core'] },
    { name: 'Upper strength', patterns: ['push', 'pull', 'carry'] },
    { name: 'Conditioning + core', patterns: ['conditioning', 'core', 'lunge'] },
    { name: 'Lower volume', patterns: ['lunge', 'hinge', 'squat'] },
    { name: 'Upper volume', patterns: ['pull', 'push', 'core'] },
  ],
};

const DOSE: Record<TrainingGoal, { sets: number; reps: string; rest: string }> = {
  'fat-loss': { sets: 3, reps: '12–15', rest: '45 s' },
  muscle: { sets: 4, reps: '8–12', rest: '75 s' },
  strength: { sets: 5, reps: '4–6', rest: '2–3 min' },
  mobility: { sets: 2, reps: '10 slow', rest: '30 s' },
  fitness: { sets: 3, reps: '10–12', rest: '60 s' },
};

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** Training days spread through the week with rest between where possible. */
const SPREAD: Record<number, number[]> = {
  2: [0, 3],
  3: [0, 2, 4],
  4: [0, 1, 3, 4],
  5: [0, 1, 2, 4, 5],
};

export type PlannedDay = {
  weekday: string;
  name: string;
  rest: boolean;
  warmup: string;
  blocks: { exercise: string; sets: number; reps: string; rest: string }[];
  finisher?: string;
};

/** A week of training from four choices; mobility always opens each session (the Geez method). */
export function workoutPlan(input: {
  goal: TrainingGoal;
  days: number;
  equipment: Equipment;
  level: Level;
  minutes: number;
}): PlannedDay[] {
  const days = Math.min(5, Math.max(2, Math.round(input.days)));
  const templates = DAY_TEMPLATES[days];
  const dose = DOSE[input.goal];
  const sets = Math.max(
    2,
    dose.sets - (input.level === 'beginner' ? 1 : 0) + (input.level === 'advanced' ? 1 : 0),
  );
  const perBlock = 9;
  const room = Math.max(2, Math.min(5, Math.floor((input.minutes - 10) / perBlock)));
  const trainingOn = new Map(SPREAD[days].map((day, index) => [day, templates[index]]));
  return WEEK.map((weekday, index) => {
    const template = trainingOn.get(index);
    if (!template)
      return {
        weekday,
        name: index === 6 ? 'Rest' : 'Active recovery',
        rest: true,
        warmup:
          index === 6 ? 'Full rest, sleep 7–9 hours' : '20–30 min walk + 10 min mobility flow',
        blocks: [],
      };
    const patterns = template.patterns.slice(0, room);
    return {
      weekday,
      name: template.name,
      rest: false,
      warmup: '8 min mobility: ankles, hips, T-spine, shoulders',
      blocks: patterns.map((pattern) => ({
        exercise: EXERCISES[pattern][input.equipment],
        sets: pattern === 'conditioning' ? Math.min(sets, 6) : sets,
        reps:
          pattern === 'conditioning'
            ? '30 s on / 30 s off'
            : pattern === 'carry'
              ? '30–40 m'
              : dose.reps,
        rest: pattern === 'conditioning' ? '—' : dose.rest,
      })),
      finisher:
        input.goal === 'fat-loss'
          ? '6 min EMOM: 10 kettlebell swings or jumping jacks'
          : input.goal === 'mobility'
            ? '5 min deep-squat hold and breathing'
            : undefined,
    };
  });
}

export type MobilityArea = 'ankles' | 'hips' | 'spine' | 'shoulders' | 'hamstrings';
export const AREA_LABEL: Record<MobilityArea, string> = {
  ankles: 'Ankles',
  hips: 'Hips',
  spine: 'Upper back',
  shoulders: 'Shoulders',
  hamstrings: 'Hamstrings',
};
/** Which routine areas each screen test points to. */
export const TEST_AREA: Record<MobilityTestId, MobilityArea> = {
  deepSquat: 'hips',
  toeTouch: 'hamstrings',
  shoulderReach: 'shoulders',
  hipSwitch: 'hips',
  ankleWall: 'ankles',
  thoracic: 'spine',
};

const MOBILITY_DRILLS: Record<MobilityArea, { name: string; seconds: number; cue: string }[]> = {
  ankles: [
    { name: 'Knee-to-wall rocks', seconds: 60, cue: '10 slow rocks each side, heel down' },
    { name: 'Calf stretch on a step', seconds: 60, cue: '30 s each side, knee straight then bent' },
    { name: 'Deep squat heel shifts', seconds: 45, cue: 'Hold the bottom, shift side to side' },
  ],
  hips: [
    { name: '90/90 switches', seconds: 60, cue: 'Sit tall, switch slowly, 6 each way' },
    { name: 'World’s greatest stretch', seconds: 90, cue: '5 each side, reach and rotate' },
    { name: 'Pigeon stretch', seconds: 60, cue: '30 s each side, breathe into the hip' },
  ],
  spine: [
    { name: 'Open books', seconds: 60, cue: '8 each side, follow your hand with your eyes' },
    { name: 'Cat–cow', seconds: 45, cue: 'Segment by segment, 8 slow rounds' },
    { name: 'Thread the needle', seconds: 60, cue: '6 each side, pause at the end range' },
  ],
  shoulders: [
    { name: 'Wall slides', seconds: 45, cue: 'Forearms on the wall, slide up 10 times' },
    { name: 'Band pull-aparts or arm circles', seconds: 45, cue: '15 slow reps' },
    { name: 'Sleeper stretch', seconds: 60, cue: '30 s each side, gentle pressure' },
  ],
  hamstrings: [
    { name: 'Hamstring floss', seconds: 60, cue: 'On your back, bend and straighten 10 each side' },
    { name: 'Elevated toe-touch', seconds: 45, cue: 'Toes on a plate, fold for 10 reps' },
    { name: 'Half-kneeling hamstring stretch', seconds: 60, cue: '30 s each side, hips square' },
  ],
};

/** A timed routine over the chosen areas, filling the minutes (breathing to close). */
export function mobilityRoutine(areas: MobilityArea[], minutes: number) {
  const chosen = areas.length ? [...new Set(areas)] : (Object.keys(AREA_LABEL) as MobilityArea[]);
  const budget = Math.max(5, Math.min(30, minutes)) * 60 - 60;
  const queue: { area: MobilityArea; name: string; seconds: number; cue: string }[] = [];
  let used = 0;
  // Round-robin through the areas so every one gets a drill before any gets a second.
  for (let round = 0; round < 3 && used < budget; round += 1)
    for (const area of chosen) {
      const drill = MOBILITY_DRILLS[area][round];
      if (!drill || used + drill.seconds > budget) continue;
      queue.push({ area, ...drill });
      used += drill.seconds;
    }
  queue.push({
    area: chosen[0],
    name: 'Box breathing',
    seconds: 60,
    cue: '4 in, 4 hold, 4 out, 4 hold',
  });
  return { drills: queue, seconds: used + 60 };
}
