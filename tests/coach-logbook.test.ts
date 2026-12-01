import { describe, expect, it } from 'vitest';
import {
  describeSets,
  lastTime,
  logbookSummary,
  matchExercise,
  parseWorkoutLine,
  parseWorkoutNotes,
  progressionHint,
  sessionEnergy,
} from '@/lib/coach-logbook';
import { floorExerciseSchema } from '@/lib/studio-floor';

describe('coach logbook: notebook shorthand', () => {
  it('reads sets × reps with load in any order', () => {
    expect(parseWorkoutLine('squats 3x12 20kg')).toEqual({
      exercise: 'squat',
      name: 'Squats',
      sets: Array.from({ length: 3 }, () => ({ reps: 12, loadKg: 20, seconds: null })),
    });
    expect(parseWorkoutLine('goblet squat 16 kg 3 sets of 10')?.sets).toHaveLength(3);
    expect(parseWorkoutLine('goblet squat 16 kg 3 sets of 10')?.sets[0]).toEqual({
      reps: 10,
      loadKg: 16,
      seconds: null,
    });
    expect(parseWorkoutLine('DB curl 3*12 @ 7.5')).toMatchObject({
      exercise: 'curl',
      sets: [{ reps: 12, loadKg: 7.5 }, { reps: 12 }, { reps: 12 }],
    });
  });
  it('reads rep lists, holds, minutes and per-side work', () => {
    expect(parseWorkoutLine('bench 12,10,8 @ 40kg')?.sets.map((set) => set.reps)).toEqual([
      12, 10, 8,
    ]);
    expect(parseWorkoutLine('plank 3x45s')).toMatchObject({
      exercise: 'plank',
      sets: [{ reps: 0, seconds: 45 }, { seconds: 45 }, { seconds: 45 }],
    });
    // A timed library exercise without a unit is still seconds.
    expect(parseWorkoutLine('wall sit 2x30')?.sets[0]).toEqual({
      reps: 0,
      loadKg: null,
      seconds: 30,
    });
    expect(parseWorkoutLine('brisk walk 20 min')).toMatchObject({
      exercise: 'custom-brisk-walk',
      name: 'Brisk walk',
      sets: [{ seconds: 1200 }],
    });
    expect(parseWorkoutLine('90/90 hip switch 2x8 each side')).toMatchObject({
      exercise: 'hip9090',
      name: '90/90 hip switch',
      perSide: true,
      sets: [{ reps: 8 }, { reps: 8 }],
    });
    expect(parseWorkoutLine('cat cow 10')).toMatchObject({
      exercise: 'catcow',
      sets: [{ reps: 10 }],
    });
  });
  it("keeps the coach's own exercises instead of forcing a wrong match", () => {
    expect(matchExercise('jump squats')).toBeNull();
    expect(matchExercise('Bulgarian split squat on bench')).toBeNull();
    expect(matchExercise('kb swings')?.id).toBe('kettlebellswing');
    expect(matchExercise('worlds greatest strech')?.id).toBe('worldsgreatest');
    expect(parseWorkoutLine('Jump squats 3x10')).toMatchObject({
      exercise: 'custom-jump-squats',
      name: 'Jump squats',
    });
  });
  it('starts a new exercise after a comma only when a name follows', () => {
    expect(
      parseWorkoutNotes(
        'cat cow 10, 90/90 switch 2x8 each side, bench 12, 10, 8 @ 40kg',
      ).exercises.map((item) => [item.name, item.sets.map((set) => set.reps)]),
    ).toEqual([
      ['Cat cow', [10]],
      ['90/90 switch', [8, 8]],
      ['Bench', [12, 10, 8]],
    ]);
  });
  it('reads a notebook page and lists the lines it could not read', () => {
    const parsed = parseWorkoutNotes(
      'cat cow 10, worlds greatest stretch 2x5 each side\nsquat 3x12; plank 2 x 1 min\n12, 10',
    );
    expect(parsed.exercises.map((item) => item.exercise)).toEqual([
      'catcow',
      'worldsgreatest',
      'squat',
      'plank',
    ]);
    expect(parsed.exercises[3]!.sets).toEqual([
      { reps: 0, loadKg: null, seconds: 60 },
      { reps: 0, loadKg: null, seconds: 60 },
    ]);
    expect(parsed.skipped).toEqual(['12, 10']);
    // Everything it produces is a valid logbook entry.
    for (const item of parsed.exercises) expect(floorExerciseSchema.parse(item)).toEqual(item);
  });
});

describe('coach logbook: energy', () => {
  it('estimates calories from work time, rest and body weight', () => {
    const energy = sessionEnergy({
      exercises: [parseWorkoutLine('squat 3x12 20kg')!, parseWorkoutLine('plank 3x45s')!],
      minutes: 20,
      weightKg: 70,
    });
    // Squat: 108 s at MET 5; plank: 135 s at MET 3.8; the rest of 20 minutes at 1.8.
    const expected =
      (5 * 3.5 * 70 * (108 / 60)) / 200 +
      (3.8 * 3.5 * 70 * (135 / 60)) / 200 +
      (1.8 * 3.5 * 70 * (20 - 243 / 60)) / 200;
    expect(energy.kcal).toBe(Math.round(expected));
    expect(energy).toMatchObject({ minutes: 20, weightKg: 70, weightAssumed: false });
  });
  it('doubles per-side work, assumes a weight when none is known and says so', () => {
    const one = sessionEnergy({ exercises: [parseWorkoutLine('cossack squat 2x8')!] });
    const both = sessionEnergy({
      exercises: [parseWorkoutLine('cossack squat 2x8 each side')!],
    });
    // 2 sets × 8 reps × 4 s (mobility tempo) = 64 s; twice that on both sides.
    expect([one.workMinutes, both.workMinutes]).toEqual([1.1, 2.1]);
    expect(one.weightAssumed).toBe(true);
    expect(sessionEnergy({ exercises: [] }).kcal).toBe(0);
  });
});

describe('coach logbook: memory and progression', () => {
  const sessions = [
    { date: '2026-11-30', exercises: [parseWorkoutLine('plank 3x40s')!] },
    {
      date: '2026-11-27',
      exercises: [parseWorkoutLine('goblet squat 3x12 16kg')!, parseWorkoutLine('plank 3x30s')!],
    },
  ];
  it('finds the latest sets and describes them', () => {
    expect(lastTime(sessions, 'gobletsquat')?.date).toBe('2026-11-27');
    expect(lastTime(sessions, 'plank')?.date).toBe('2026-11-30');
    expect(lastTime(sessions, 'squat')).toBeNull();
    expect(describeSets(parseWorkoutLine('goblet squat 3x12 16kg')!)).toBe('3 × 12 @ 16 kg');
    expect(describeSets(parseWorkoutLine('bench 12,10,8 @ 40kg')!)).toBe('12, 10, 8 @ 40 kg');
    expect(describeSets(parseWorkoutLine('hip switch 2x8 each side')!)).toBe('2 × 8 each side');
  });
  it('suggests the next small step', () => {
    const heavy = progressionHint(parseWorkoutLine('goblet squat 3x12 16kg')!);
    expect(heavy.text).toContain('18.5 kg');
    expect(heavy.next.sets[0]).toEqual({ reps: 8, loadKg: 18.5, seconds: null });
    expect(progressionHint(parseWorkoutLine('goblet squat 3x10 16kg')!).next.sets[0]!.reps).toBe(
      11,
    );
    expect(progressionHint(parseWorkoutLine('squat 3x12')!).next.sets[0]!.reps).toBe(14);
    expect(progressionHint(parseWorkoutLine('squat 3x20')!).text).toContain('harder variation');
    expect(progressionHint(parseWorkoutLine('plank 3x40s')!).next.sets[0]!.seconds).toBe(45);
  });
  it('rolls sessions up for reports', () => {
    const summary = logbookSummary(
      [
        { ...sessions[0]!, mode: 'online', minutes: 15, bodyweightKg: 70 },
        { ...sessions[1]!, mode: 'studio', minutes: 30, bodyweightKg: null },
      ],
      72,
    );
    expect(summary).toMatchObject({ sessions: 2, online: 1, inStudio: 1, minutes: 45, sets: 9 });
    expect(summary.kcal).toBeGreaterThan(0);
    expect(summary.top[0]).toEqual({ name: 'Plank', sets: 6 });
    expect(summary.weightAssumed).toBe(false);
  });
});
