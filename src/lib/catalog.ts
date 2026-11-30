import { exerciseLibrary } from './exercise-library';
export const exercises = exerciseLibrary;
export function exerciseName(id: string) {
  return exercises.find((e) => e.id === id)?.name ?? 'Custom exercise';
}
/** Geez Squad starter plan: mobility first, then strength. */
export const starterBlocks = [
  {
    id: 'foundation-worldsgreatest',
    exercise: 'worldsgreatest' as const,
    sets: 2,
    reps: 6,
    rest: 30,
  },
  { id: 'foundation-deepsquat', exercise: 'deepsquathold' as const, sets: 2, reps: 30, rest: 30 },
  { id: 'foundation-squat', exercise: 'squat' as const, sets: 3, reps: 12, rest: 60 },
  { id: 'foundation-pushup', exercise: 'pushup' as const, sets: 3, reps: 10, rest: 60 },
  { id: 'foundation-plank', exercise: 'plank' as const, sets: 3, reps: 30, rest: 45 },
];
