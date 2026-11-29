import { describe, expect, it } from 'vitest';
import {
  buildSessionReport,
  buildWeeklyReport,
  estimateCalories,
  findWeaknesses,
  sessionReportText,
  summarizeExercises,
  ASSUMED_BODYWEIGHT_KG,
  type ReportSet,
} from '@/lib/session-report';
import { correctivePlan, estimateMinutes } from '@/lib/corrective-plan';

const at = (minutes: number, base = '2026-11-28T06:00:00.000Z') =>
  new Date(Date.parse(base) + minutes * 60000).toISOString();

function set(partial: Partial<ReportSet> & { exercise: string }): ReportSet {
  return {
    setNumber: 1,
    target: 10,
    reps: 10,
    holdMs: 0,
    activeMs: 60000,
    formScore: 80,
    qualityScore: 80,
    rangeDegrees: null,
    repSeconds: 2,
    rejectedReps: 0,
    completed: true,
    classId: 'class-1',
    startedAt: at(0),
    endedAt: at(1),
    ...partial,
  };
}

describe('calorie estimate', () => {
  it('uses MET by movement group, active time and check-in bodyweight', () => {
    // Lower body MET 5 × 3.5 × 70 kg / 200 × 10 min = 61.25 kcal
    const result = estimateCalories([set({ exercise: 'squat', activeMs: 600000 })], 70);
    expect(result).toEqual({ kcal: 61, bodyweightKg: 70, basis: 'check-in' });
  });
  it('assumes a bodyweight when none is recorded or it is implausible', () => {
    expect(estimateCalories([set({ exercise: 'squat' })], null).basis).toBe('assumed');
    expect(estimateCalories([set({ exercise: 'squat' })], 900).bodyweightKg).toBe(
      ASSUMED_BODYWEIGHT_KG,
    );
  });
});

describe('exercise summary and weaknesses', () => {
  it('applies corrections and computes completion, range share and asymmetry', () => {
    const [squat] = summarizeExercises([
      set({ exercise: 'squat', reps: 6, correction: { reps: 8, holdMs: 0 }, rangeDegrees: 30 }),
      set({ exercise: 'squat', setNumber: 2, reps: 10, rangeDegrees: 30 }),
    ]);
    expect(squat.amount).toBe(18);
    expect(squat.completion).toBe(0.9);
    // Squat default range 155 → 112 = 43 degrees; 30 / 43 ≈ 0.7
    expect(squat.rangeShare).toBe(0.7);
    const [curl] = summarizeExercises([
      set({
        exercise: 'curl',
        reps: 10,
        arms: { left: { reps: 10 }, right: { reps: 6 } },
      }),
    ]);
    expect(curl.asymmetry).toBe(0.4);
  });

  it('flags endurance, range, form, tempo and asymmetry by severity', () => {
    const weaknesses = findWeaknesses(
      summarizeExercises([
        set({ exercise: 'squat', reps: 5, rangeDegrees: 25, formScore: 55, repSeconds: 0.8 }),
        set({ exercise: 'curl', arms: { left: { reps: 10 }, right: { reps: 6 } } }),
      ]),
    );
    expect(weaknesses[0].severity).toBe(3);
    expect(new Set(weaknesses.map((w) => w.issue))).toEqual(
      new Set(['endurance', 'range', 'form', 'tempo', 'asymmetry']),
    );
  });
});

describe('corrective plan', () => {
  it('starts with mobility, targets the weakest family first and keeps stable IDs', () => {
    const plan = correctivePlan([
      { exercise: 'squat', name: 'Squat', issue: 'range', detail: '', severity: 3 },
      { exercise: 'pushup', name: 'Push-up', issue: 'form', detail: '', severity: 1 },
    ]);
    expect(plan.blocks[0].exercise).toBe('catcow');
    expect(plan.blocks.slice(2, 4).map((b) => b.exercise)).toEqual(['anklerocks', 'deepsquathold']);
    expect(plan.blocks.length).toBeLessThanOrEqual(7);
    expect(new Set(plan.blocks.map((b) => b.exercise)).size).toBe(plan.blocks.length);
    expect(correctivePlan(plan.blocks.length ? [] : []).blocks.map((b) => b.id)).toEqual(
      correctivePlan([]).blocks.map((b) => b.id),
    );
    expect(estimateMinutes(plan.blocks)).toBeGreaterThanOrEqual(5);
  });
});

describe('session report', () => {
  it('scores the session, compares with the previous one and builds a share text', () => {
    const report = buildSessionReport({
      title: '1-on-1 strength',
      coachName: 'Coach',
      trainee: { id: 'u1', name: 'Trainee' },
      sets: [
        set({ exercise: 'squat', reps: 10, formScore: 90, qualityScore: 88 }),
        set({ exercise: 'squat', setNumber: 2, reps: 10, startedAt: at(3), endedAt: at(4) }),
        set({
          exercise: 'duckwalk',
          target: 30,
          reps: 0,
          holdMs: 30000,
          formScore: null,
          qualityScore: null,
        }),
      ],
      previousSets: [
        set({
          exercise: 'squat',
          reps: 7,
          formScore: 70,
          startedAt: at(-3000),
          endedAt: at(-2999),
        }),
      ],
      checkIn: { energy: 4, soreness: 2, sleepHours: 7, bodyweightKg: 72, createdAt: at(-60) },
    });
    expect(report.totals).toMatchObject({ sets: 3, reps: 20, holdSeconds: 30 });
    expect(report.scores.completion).toBe(100);
    expect(report.calories.basis).toBe('check-in');
    expect(report.progress?.amountDelta).toBe(13);
    expect(report.progress?.formDelta).toBeGreaterThan(0);
    expect(report.grade).not.toBe('Building');
    expect(report.readiness).toEqual({ energy: 4, soreness: 2, sleepHours: 7 });
    const text = sessionReportText(report);
    expect(text).toContain('Trainee');
    expect(text).toContain('kcal (estimate)');
  });

  it('reports an empty session honestly', () => {
    const report = buildSessionReport({
      title: 'Empty',
      coachName: 'Coach',
      trainee: { id: 'u1', name: 'T' },
      sets: [],
    });
    expect(report.scores.overall).toBe(0);
    expect(report.headline).toContain('No sets');
  });
});

describe('weekly report', () => {
  it('compares this week with last week, finds improvements and a streak', () => {
    const now = new Date('2026-11-29T12:00:00.000Z');
    const report = buildWeeklyReport({
      trainee: { id: 'u1', name: 'T' },
      now,
      timeZone: 'Asia/Kolkata',
      sets: [
        set({
          exercise: 'squat',
          reps: 12,
          formScore: 85,
          classId: 'a',
          startedAt: '2026-11-29T05:00:00Z',
        }),
        set({
          exercise: 'squat',
          reps: 12,
          formScore: 85,
          classId: 'b',
          startedAt: '2026-11-28T05:00:00Z',
        }),
        set({
          exercise: 'squat',
          reps: 8,
          formScore: 70,
          classId: 'c',
          startedAt: '2026-11-20T05:00:00Z',
        }),
        set({
          exercise: 'squat',
          reps: 8,
          formScore: 70,
          classId: 'old',
          startedAt: '2026-10-01T05:00:00Z',
        }),
      ],
    });
    expect(report.thisWeek.sessions).toBe(2);
    expect(report.lastWeek.sessions).toBe(1);
    expect(report.consistency.streakDays).toBe(2);
    expect(report.improvements.some((s) => s.includes('form up'))).toBe(true);
    expect(report.exercises[0].previous?.amount).toBe(8);
  });
});
