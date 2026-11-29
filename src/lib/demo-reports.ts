/**
 * Illustrative sets for the public sample workspace (/demo), so the session and weekly
 * reports show what a real report looks like. Deterministic per trainee index; never used
 * for signed-in accounts.
 */
import { starterBlocks } from './catalog';
import { exerciseDefinition, isAutomaticExercise } from './exercise-library';
import { getExerciseProfile } from './exercise-profiles';
import type { ReportSet } from './session-report';
import type { Block } from './types';

const PROFILES = [
  { completion: 1, form: 88, range: 0.96, tempo: 2.4 },
  { completion: 0.82, form: 71, range: 0.74, tempo: 1.6 },
  { completion: 0.66, form: 62, range: 0.68, tempo: 1.1 },
  { completion: 0.94, form: 80, range: 0.88, tempo: 2 },
];

export function sampleSessionSets(
  session: { id: string; startsAt: string; workout?: Block[] },
  traineeIndex: number,
  improvement = 0,
): ReportSet[] {
  const p = PROFILES[traineeIndex % PROFILES.length];
  const blocks = session.workout?.length ? session.workout : starterBlocks;
  let clock = Date.parse(session.startsAt) + 5 * 60000;
  const sets: ReportSet[] = [];
  for (const block of blocks) {
    const timed = exerciseDefinition(block.exercise).targetUnit === 'seconds';
    for (let n = 1; n <= block.sets; n++) {
      // Later sets fade a little for the less conditioned profiles.
      const fade = Math.max(
        0.4,
        Math.min(1, p.completion + improvement - (n - 1) * (1 - p.completion) * 0.3),
      );
      const amount = Math.max(1, Math.round(block.reps * fade));
      const activeMs = timed ? amount * 1000 : amount * p.tempo * 1000;
      const auto = isAutomaticExercise(block.exercise);
      const span = auto
        ? Math.abs(
            getExerciseProfile(block.exercise).topAngle -
              getExerciseProfile(block.exercise).bottomAngle,
          )
        : 0;
      const startedAt = new Date(clock).toISOString();
      clock += activeMs + block.rest * 1000;
      sets.push({
        exercise: block.exercise,
        setNumber: n,
        target: block.reps,
        reps: timed ? 0 : amount,
        holdMs: timed ? amount * 1000 : 0,
        activeMs,
        formScore: auto ? Math.min(98, p.form + improvement * 40 - (n - 1) * 2) : null,
        qualityScore: auto ? Math.min(98, p.form - 4 + improvement * 40) : null,
        rangeDegrees: auto ? Math.round(span * Math.min(1.05, p.range + improvement)) : null,
        repSeconds: timed ? null : p.tempo,
        rejectedReps: auto && traineeIndex % 4 === 2 ? 1 : 0,
        completed: amount >= block.reps,
        targetUnit: timed ? 'seconds' : 'reps',
        classId: session.id,
        startedAt,
        endedAt: new Date(Date.parse(startedAt) + activeMs).toISOString(),
      });
    }
  }
  return sets;
}

/** Two weeks of sample training: three sessions this week, two last week, form improving. */
export function sampleWeekSets(traineeIndex: number, now = Date.now()): ReportSet[] {
  const days = [1, 3, 5, 8, 11];
  return days.flatMap((daysAgo, i) =>
    sampleSessionSets(
      {
        id: `sample-week-${daysAgo}`,
        startsAt: new Date(now - daysAgo * 86400000).toISOString(),
      },
      traineeIndex,
      // More recent sessions improve slightly.
      (days.length - i) * 0.02,
    ),
  );
}
