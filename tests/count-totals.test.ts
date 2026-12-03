import { describe, expect, it } from 'vitest';
import {
  clampCount,
  countLimit,
  countTotals,
  effectiveCount,
  type CountedSet,
} from '../src/lib/count-totals';
import { maxPlausibleReps } from '../src/lib/validation';

const set = (overrides: Partial<CountedSet> = {}): CountedSet => ({
  id: 'set-1',
  exercise: 'squat',
  setNumber: 1,
  target: 10,
  reps: 10,
  holdMs: 0,
  activeMs: 30000,
  seconds: false,
  source: 'automatic',
  correction: null,
  ...overrides,
});

describe('count totals', () => {
  it('uses the latest correction over the measured count', () => {
    expect(effectiveCount(set())).toBe(10);
    expect(effectiveCount(set({ correction: { reps: 12, holdMs: 0 } }))).toBe(12);
    expect(effectiveCount(set({ correction: { reps: 0, holdMs: 0 } }))).toBe(0);
    expect(effectiveCount(set({ seconds: true, reps: 0, holdMs: 29600, correction: null }))).toBe(
      30,
    );
    expect(
      effectiveCount(
        set({ seconds: true, reps: 0, holdMs: 29600, correction: { reps: 0, holdMs: 20000 } }),
      ),
    ).toBe(20);
  });

  it('caps a count at what the server accepts for the observed time', () => {
    expect(countLimit(set({ activeMs: 3500 }))).toBe(maxPlausibleReps(3500));
    expect(countLimit(set({ activeMs: 0 }))).toBe(1);
    expect(countLimit(set({ seconds: true, activeMs: 45900 }))).toBe(45);
  });

  it('clamps typed values to whole numbers inside the limit', () => {
    const tenSeconds = set({ activeMs: 3500 });
    expect(clampCount(tenSeconds, 999)).toBe(maxPlausibleReps(3500));
    expect(clampCount(tenSeconds, -4)).toBe(0);
    expect(clampCount(tenSeconds, 4.9)).toBe(4);
    expect(clampCount(tenSeconds, Number.NaN)).toBe(0);
  });

  it('totals rep and hold sets separately with corrections applied', () => {
    const totals = countTotals([
      set({ id: 'a', reps: 10 }),
      set({ id: 'b', setNumber: 2, reps: 8, correction: { reps: 11, holdMs: 0 } }),
      set({ id: 'c', exercise: 'plank', seconds: true, reps: 0, holdMs: 30000 }),
      set({
        id: 'd',
        exercise: 'plank',
        setNumber: 2,
        seconds: true,
        reps: 0,
        holdMs: 30000,
        correction: { reps: 0, holdMs: 25000 },
      }),
    ]);
    expect(totals).toEqual({
      sets: 4,
      repSets: 2,
      reps: 21,
      holdSets: 2,
      holdSeconds: 55,
      corrected: 2,
    });
  });

  it('is all zero before any set is saved', () => {
    expect(countTotals([])).toEqual({
      sets: 0,
      repSets: 0,
      reps: 0,
      holdSets: 0,
      holdSeconds: 0,
      corrected: 0,
    });
  });
});
