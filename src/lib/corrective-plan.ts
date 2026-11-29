/**
 * Corrective workouts: turn the weaknesses found in a trainee's recent sets into a short,
 * mobility-first plan. Pure and deterministic so the session report, the weekly report
 * and the "Assign as plan" action all produce the same blocks for the same input.
 */
import type { Block, ExerciseId } from './types';

export type WeaknessIssue = 'range' | 'form' | 'tempo' | 'endurance' | 'asymmetry' | 'rejected';

export type Weakness = {
  exercise: string;
  name: string;
  issue: WeaknessIssue;
  detail: string;
  /** 1 (mild) to 3 (needs attention first). */
  severity: 1 | 2 | 3;
};

type Family = 'squat' | 'hinge' | 'push' | 'pull' | 'overhead' | 'core' | 'conditioning' | 'other';

const FAMILY: Record<string, Family> = {
  squat: 'squat',
  gobletsquat: 'squat',
  sumosquat: 'squat',
  lunge: 'squat',
  reverselunge: 'squat',
  laterallunge: 'squat',
  wallsit: 'squat',
  stepup: 'squat',
  calfraise: 'squat',
  romaniandeadlift: 'hinge',
  glutebridge: 'hinge',
  kettlebellswing: 'hinge',
  pushup: 'push',
  inclinepushup: 'push',
  kneepushup: 'push',
  wallpushup: 'push',
  floorpress: 'push',
  curl: 'pull',
  hammercurl: 'pull',
  row: 'pull',
  bandrow: 'pull',
  tricepsextension: 'pull',
  shoulderpress: 'overhead',
  lateralraise: 'overhead',
  frontraise: 'overhead',
  plank: 'core',
  sideplank: 'core',
  crunch: 'core',
  deadbug: 'core',
  birddog: 'core',
  jumpingjack: 'conditioning',
  highknees: 'conditioning',
  stepjack: 'conditioning',
  mountainclimber: 'conditioning',
  skipping: 'conditioning',
  battleropes: 'conditioning',
};

export const familyOf = (exercise: string): Family => FAMILY[exercise] ?? 'other';

type Drill = { exercise: ExerciseId; sets: number; reps: number; rest: number };
const d = (exercise: ExerciseId, sets: number, reps: number, rest = 30): Drill => ({
  exercise,
  sets,
  reps,
  rest,
});

/** Corrective drills per movement family and issue. Seconds for timed drills, reps otherwise. */
const DRILLS: Record<Family, Partial<Record<WeaknessIssue, Drill[]>> & { base: Drill[] }> = {
  squat: {
    range: [
      d('anklerocks', 2, 10),
      d('deepsquathold', 3, 30),
      d('duckwalk', 3, 20),
      d('cossacksquat', 2, 6),
    ],
    form: [d('glutebridge', 3, 12), d('wallsit', 3, 30), d('deepsquathold', 2, 30)],
    tempo: [d('wallsit', 3, 30), d('squat', 2, 8, 60)],
    endurance: [d('duckwalk', 3, 30), d('wallsit', 3, 40)],
    asymmetry: [d('reverselunge', 3, 8), d('cossacksquat', 2, 6)],
    base: [d('deepsquathold', 2, 30), d('duckwalk', 2, 20)],
  },
  hinge: {
    range: [d('hamstringstretch', 3, 30), d('inchworm', 2, 6), d('worldsgreatest', 2, 6)],
    form: [d('glutebridge', 3, 12), d('birddog', 3, 10), d('deadbug', 2, 10)],
    tempo: [d('glutebridge', 3, 10), d('birddog', 2, 10)],
    endurance: [d('glutebridge', 3, 15), d('plank', 3, 30)],
    base: [d('hamstringstretch', 2, 30), d('glutebridge', 2, 12)],
  },
  push: {
    range: [d('thoracicrotation', 2, 8), d('inclinepushup', 3, 10), d('wallslides', 2, 10)],
    form: [d('plank', 3, 30), d('kneepushup', 3, 8), d('bearcrawl', 3, 20)],
    tempo: [d('kneepushup', 3, 8), d('plank', 2, 30)],
    endurance: [d('inclinepushup', 3, 12), d('bearcrawl', 3, 25)],
    base: [d('wallpushup', 2, 12), d('bearcrawl', 2, 20)],
  },
  pull: {
    range: [d('wallslides', 2, 10), d('thoracicrotation', 2, 8)],
    form: [d('bandrow', 3, 12), d('wallslides', 2, 10)],
    tempo: [d('bandrow', 3, 10)],
    endurance: [d('bandrow', 3, 15), d('farmercarry', 3, 30)],
    asymmetry: [d('bandrow', 3, 10), d('farmercarry', 2, 30)],
    base: [d('bandrow', 2, 12)],
  },
  overhead: {
    range: [d('wallslides', 3, 10), d('thoracicrotation', 2, 8), d('catcow', 2, 8)],
    form: [d('plank', 3, 30), d('birddog', 3, 10), d('wallslides', 2, 10)],
    tempo: [d('wallslides', 3, 8)],
    endurance: [d('farmercarry', 3, 30), d('plank', 2, 30)],
    asymmetry: [d('farmercarry', 3, 30)],
    base: [d('wallslides', 2, 10)],
  },
  core: {
    range: [d('catcow', 2, 8), d('childspose', 2, 30)],
    form: [d('deadbug', 3, 10), d('birddog', 3, 10), d('bearcrawl', 3, 20)],
    tempo: [d('deadbug', 3, 8)],
    endurance: [d('plank', 3, 30), d('sideplank', 2, 20), d('bearcrawl', 3, 20)],
    base: [d('deadbug', 2, 10)],
  },
  conditioning: {
    tempo: [d('skipping', 3, 30), d('highknees', 3, 20)],
    endurance: [d('skipping', 4, 30, 30), d('mountainclimber', 3, 20)],
    form: [d('plank', 2, 30), d('bearcrawl', 2, 20)],
    base: [d('skipping', 2, 30)],
  },
  other: {
    base: [d('catcow', 2, 8), d('worldsgreatest', 2, 6), d('duckwalk', 2, 20)],
  },
};

const WARM_UP: Drill[] = [d('catcow', 1, 8, 15), d('worldsgreatest', 1, 6, 15)];
const MAX_BLOCKS = 7;

export type CorrectivePlan = {
  title: string;
  summary: string;
  focus: string[];
  blocks: Block[];
};

/**
 * Corrective plan for a list of weaknesses: a short mobility warm-up, then drills for the
 * most severe issues first. Block IDs are stable for the same input.
 */
export function correctivePlan(weaknesses: Weakness[], label = 'Corrective'): CorrectivePlan {
  const ordered = [...weaknesses].sort((a, b) => b.severity - a.severity);
  const picks: Drill[] = [...WARM_UP];
  const focus: string[] = [];
  for (const weakness of ordered) {
    const family = familyOf(weakness.exercise);
    const drills = DRILLS[family][weakness.issue] ?? DRILLS[family].base;
    focus.push(`${weakness.name}: ${ISSUE_LABEL[weakness.issue]}`);
    for (const drill of drills) {
      if (picks.length >= MAX_BLOCKS) break;
      if (!picks.some((p) => p.exercise === drill.exercise)) picks.push(drill);
    }
  }
  if (picks.length === WARM_UP.length) picks.push(...DRILLS.other.base.slice(2));
  const blocks: Block[] = picks.map((drill, index) => ({
    id: `corrective-${index + 1}-${drill.exercise}`,
    exercise: drill.exercise,
    sets: drill.sets,
    reps: drill.reps,
    rest: drill.rest,
  }));
  return {
    title: `${label} plan`,
    summary: ordered.length
      ? `Targets ${[...new Set(focus.slice(0, 3))].join(', ')}. Mobility first, about ${estimateMinutes(blocks)} minutes.`
      : `A general mobility flow to keep you moving well, about ${estimateMinutes(blocks)} minutes.`,
    focus: [...new Set(focus)],
    blocks,
  };
}

export const ISSUE_LABEL: Record<WeaknessIssue, string> = {
  range: 'range of motion',
  form: 'form and alignment',
  tempo: 'tempo control',
  endurance: 'endurance',
  asymmetry: 'left/right balance',
  rejected: 'reps falling short',
};

/** Rough duration: work time (reps × 3 s or timed seconds) plus rest between sets. */
export function estimateMinutes(blocks: Block[]) {
  const timed = new Set([
    'duckwalk',
    'bearcrawl',
    'crabwalk',
    'deepsquathold',
    'frogstretch',
    'hamstringstretch',
    'childspose',
    'plank',
    'sideplank',
    'wallsit',
    'skipping',
    'battleropes',
    'farmercarry',
  ]);
  const seconds = blocks.reduce(
    (total, b) =>
      total + b.sets * (timed.has(b.exercise) ? b.reps : b.reps * 3) + (b.sets - 1) * b.rest,
    0,
  );
  return Math.max(5, Math.round(seconds / 60));
}
