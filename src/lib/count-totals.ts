/**
 * Pure helpers for the coach's live count panel: the number a saved set stands at after any
 * correction, the largest count the server accepts for it, and the trainee's session totals.
 */
import { maxPlausibleReps } from './validation';

export type CountedSet = {
  id: string;
  exercise: string;
  setNumber: number;
  target: number;
  reps: number;
  holdMs: number;
  activeMs: number;
  seconds: boolean;
  source: 'automatic' | 'manual' | 'timer';
  correction: { reps: number; holdMs: number } | null;
};

/** The count a set stands at now: the latest correction, else what was measured. */
export const effectiveCount = (set: CountedSet) =>
  set.seconds
    ? Math.round((set.correction?.holdMs ?? set.holdMs) / 1000)
    : (set.correction?.reps ?? set.reps);

/** The largest count the server accepts for the set's observed time (see maxPlausibleReps). */
export const countLimit = (set: CountedSet) =>
  set.seconds ? Math.floor(set.activeMs / 1000) : maxPlausibleReps(set.activeMs);

/** Keeps a typed or stepped count inside what the server accepts for the set. */
export const clampCount = (set: CountedSet, value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(countLimit(set), Math.trunc(value))) : 0;

export type CountTotals = {
  /** Finished sets on record. */
  sets: number;
  /** Rep sets and the reps they stand at after corrections. */
  repSets: number;
  reps: number;
  /** Timed sets and the seconds they stand at after corrections. */
  holdSets: number;
  holdSeconds: number;
  /** Sets the coach has corrected at least once. */
  corrected: number;
};

/** Session totals for one trainee, using each set's corrected count. */
export function countTotals(sets: readonly CountedSet[]): CountTotals {
  const totals: CountTotals = {
    sets: sets.length,
    repSets: 0,
    reps: 0,
    holdSets: 0,
    holdSeconds: 0,
    corrected: 0,
  };
  for (const set of sets) {
    const count = effectiveCount(set);
    if (set.seconds) {
      totals.holdSets += 1;
      totals.holdSeconds += count;
    } else {
      totals.repSets += 1;
      totals.reps += count;
    }
    if (set.correction) totals.corrected += 1;
  }
  return totals;
}
