import { describe, expect, it } from 'vitest';
import {
  analyzeStep,
  bodyContext,
  buildReport,
  checkFraming,
  higherIsBetter,
  J,
  liveProgress,
  lowerIsBetter,
  parseSnapshot,
  reportMessage,
  snapshotOf,
  squatReps,
  stepById,
  type Landmark,
  type ScanFrame,
} from '@/lib/body-check';

// Synthetic poses on a 1000 × 1000 image (so normalised and pixel geometry match). These prove
// the geometry and the state machines; they are not evidence of accuracy on real bodies.
type Pts = Partial<Record<number, [number, number]>>;
function pose(points: Pts, vis = 0.99): Landmark[] {
  return Array.from({ length: 33 }, (_, i) => {
    const p = points[i];
    return p
      ? { x: p[0], y: p[1], visibility: vis, presence: vis }
      : { x: 0.5, y: 0.5, visibility: 0 };
  });
}
const frame = (t: number, points: Pts, vis?: number): ScanFrame => ({
  t,
  pose: pose(points, vis),
  width: 1000,
  height: 1000,
});

/** Standing, facing the camera. The person's left appears on the image right. */
function front(
  o: {
    shoulderDrop?: number;
    hipDrop?: number;
    hipY?: number;
    kneeIn?: number;
    wristsUp?: boolean;
    liftRight?: number;
    liftLeft?: number;
    sway?: number;
  } = {},
): Pts {
  const hipY = o.hipY ?? 0.55;
  const sx = o.sway ?? 0;
  const kneeY = 0.72;
  return {
    [J.nose]: [0.5, 0.12],
    [J.lEar]: [0.53, 0.12],
    [J.rEar]: [0.47, 0.12],
    [J.lEye]: [0.51, 0.11],
    [J.rEye]: [0.49, 0.11],
    [J.lShoulder]: [0.6 + sx, 0.25 + (o.shoulderDrop ?? 0)],
    [J.rShoulder]: [0.4 + sx, 0.25],
    [J.lElbow]: [0.62, o.wristsUp ? 0.12 : 0.38],
    [J.rElbow]: [0.38, o.wristsUp ? 0.12 : 0.38],
    [J.lWrist]: [o.wristsUp ? 0.61 : 0.63, o.wristsUp ? 0.0 + 0.02 : 0.5],
    [J.rWrist]: [o.wristsUp ? 0.39 : 0.37, o.wristsUp ? 0.02 : 0.5],
    [J.lHip]: [0.56 + sx, hipY + (o.hipDrop ?? 0)],
    [J.rHip]: [0.44 + sx, hipY],
    [J.lKnee]: [0.56 - (o.kneeIn ?? 0), kneeY],
    [J.rKnee]: [0.44 + (o.kneeIn ?? 0), kneeY],
    [J.lAnkle]: [0.56, 0.9 - (o.liftLeft ?? 0)],
    [J.rAnkle]: [0.44, 0.9 - (o.liftRight ?? 0)],
    [J.lHeel]: [0.56, 0.92 - (o.liftLeft ?? 0)],
    [J.rHeel]: [0.44, 0.92 - (o.liftRight ?? 0)],
    [J.lToe]: [0.57, 0.93 - (o.liftLeft ?? 0)],
    [J.rToe]: [0.43, 0.93 - (o.liftRight ?? 0)],
  };
}

/** Standing side-on, facing image right, with the left side toward the camera. */
function side(o: { earForward?: number; wristY?: number; fold?: boolean } = {}): Pts {
  const fold = o.fold;
  return {
    [J.nose]: [0.53 + (o.earForward ?? 0), fold ? 0.55 : 0.12],
    [J.lEar]: [0.5 + (o.earForward ?? 0), fold ? 0.52 : 0.12],
    [J.lShoulder]: [fold ? 0.6 : 0.5, fold ? 0.5 : 0.25],
    [J.lElbow]: [fold ? 0.6 : 0.5, fold ? 0.68 : 0.38],
    [J.lWrist]: [fold ? 0.58 : 0.5, o.wristY ?? 0.5],
    [J.lHip]: [0.5, 0.55],
    [J.lKnee]: [0.5, 0.72],
    [J.lAnkle]: [0.5, 0.9],
    [J.lHeel]: [0.48, 0.92],
    [J.lToe]: [0.54, 0.93],
    // The far side, mostly hidden.
    [J.rShoulder]: [0.51, fold ? 0.5 : 0.25],
    [J.rHip]: [0.505, 0.55],
    [J.rKnee]: [0.505, 0.72],
    [J.rAnkle]: [0.505, 0.9],
  };
}

const frames = (n: number, make: (i: number) => Pts, dt = 50) =>
  Array.from({ length: n }, (_, i) => frame(i * dt, make(i)));

describe('scores', () => {
  it('maps values onto 0–100 bands', () => {
    expect(lowerIsBetter(1, 1.5, 5)).toBe(100);
    expect(lowerIsBetter(5, 1.5, 5)).toBe(40);
    expect(higherIsBetter(175, 170, 140)).toBe(100);
    expect(higherIsBetter(140, 170, 140)).toBe(40);
    expect(higherIsBetter(0, 170, 140)).toBe(5);
  });
});

describe('framing', () => {
  it('asks for the missing part of the body', () => {
    expect(checkFraming(stepById('posture-front'), null).ok).toBe(false);
    const noFeet = front();
    delete noFeet[J.lAnkle];
    delete noFeet[J.rAnkle];
    expect(checkFraming(stepById('posture-front'), frame(0, noFeet)).hint).toMatch(/feet/);
    expect(checkFraming(stepById('posture-front'), frame(0, front())).ok).toBe(true);
  });
  it('checks the camera angle the test needs', () => {
    expect(checkFraming(stepById('posture-side'), frame(0, front())).hint).toMatch(/sideways/);
    expect(checkFraming(stepById('posture-side'), frame(0, side())).ok).toBe(true);
    expect(checkFraming(stepById('reach'), frame(0, side())).hint).toMatch(/face the camera/i);
  });
  it('accepts a real profile whose far side is hidden behind the body', () => {
    // The pose model reports the hidden shoulder, hip, knee and ankle with low visibility.
    const hidden = frame(0, side());
    for (const i of [J.rShoulder, J.rHip, J.rKnee, J.rAnkle]) hidden.pose[i].visibility = 0.2;
    expect(checkFraming(stepById('posture-side'), hidden).ok).toBe(true);
    expect(checkFraming(stepById('fold'), hidden).ok).toBe(true);
    expect(
      analyzeStep(
        'posture-side',
        Array.from({ length: 20 }, (_, i) => ({ ...hidden, t: i * 50 })),
      ).status,
    ).toBe('done');
  });
  it('holds a started test through small turns but needs a clear view to start', () => {
    // Shoulders 126 px apart over a 300 px torso: a facing ratio of 0.42, a partial turn.
    const partial = side();
    partial[J.rShoulder] = [0.374, 0.25];
    const f = frame(0, partial);
    expect(checkFraming(stepById('posture-side'), f).ok).toBe(false);
    expect(checkFraming(stepById('posture-side'), f, true).ok).toBe(true);
    // Facing the camera still ends it.
    expect(checkFraming(stepById('posture-side'), frame(0, front()), true).ok).toBe(false);
  });
});

describe('posture', () => {
  it('reads a level stance as level', () => {
    const r = analyzeStep(
      'posture-front',
      frames(20, () => front()),
    );
    expect(r.status).toBe('done');
    const shoulder = r.metrics.find((m) => m.id === 'shoulderLevel')!;
    expect(shoulder.value).toBeLessThan(0.5);
    expect(shoulder.score).toBe(100);
  });
  it('names the lower shoulder and inward knees', () => {
    const r = analyzeStep(
      'posture-front',
      frames(20, () => front({ shoulderDrop: 0.02, kneeIn: 0.04 })),
    );
    const shoulder = r.metrics.find((m) => m.id === 'shoulderLevel')!;
    expect(shoulder.detail).toBe('Left shoulder lower');
    expect(shoulder.value).toBeGreaterThan(4);
    expect(shoulder.score).toBeLessThan(60);
    expect(r.metrics.find((m) => m.id === 'kneeLine')!.detail).toMatch(/inward/);
  });
  it('measures forward head from the side', () => {
    const upright = analyzeStep(
      'posture-side',
      frames(20, () => side()),
    );
    const poking = analyzeStep(
      'posture-side',
      frames(20, () => side({ earForward: 0.08 })),
    );
    const fh = (r: typeof upright) => r.metrics.find((m) => m.id === 'forwardHead')!;
    expect(fh(upright).value).toBeLessThan(2);
    expect(fh(poking).value).toBeGreaterThan(25);
    expect(fh(poking).score).toBeLessThan(fh(upright).score);
  });
  it('reports unclear when the body is not visible', () => {
    const r = analyzeStep(
      'posture-front',
      frames(20, () => ({ [J.nose]: [0.5, 0.5] })),
    );
    expect(r.status).toBe('unclear');
  });
});

describe('reach', () => {
  it('scores arms overhead higher than arms down', () => {
    const up = analyzeStep(
      'reach',
      frames(20, () => front({ wristsUp: true })),
    );
    const down = analyzeStep(
      'reach',
      frames(20, () => front()),
    );
    const value = (r: typeof up) => r.metrics.find((m) => m.id === 'overheadReach')!.value;
    expect(value(up)).toBeGreaterThan(165);
    expect(value(down)).toBeLessThan(30);
  });
});

describe('squat test', () => {
  // 4 reps: 10 frames standing, 10 frames down to parallel (hip y = knee y), repeat.
  const cycle = (i: number) => {
    const phase = i % 20;
    const depth = phase < 10 ? 0 : Math.sin(((phase - 10) / 10) * Math.PI);
    return front({ hipY: 0.55 + depth * 0.17 });
  };
  it('counts full reps and measures depth', () => {
    const run = frames(85, cycle, 100);
    expect(squatReps(run).reps).toHaveLength(4);
    const r = analyzeStep('squat', run);
    expect(r.metrics.find((m) => m.id === 'squatReps')!.value).toBe(4);
    expect(r.metrics.find((m) => m.id === 'squatDepth')!.value).toBeGreaterThan(90);
  });
  it('does not count shallow bobs', () => {
    const run = frames(80, (i) => front({ hipY: 0.55 + (i % 20 < 10 ? 0 : 0.03) }), 100);
    expect(squatReps(run).reps).toHaveLength(0);
  });
  it('shows the live rep count', () => {
    const live = liveProgress(stepById('squat'), frames(85, cycle, 100), 8500);
    expect(live.readout).toBe('4 reps');
    expect(live.done).toBe(false);
  });
});

describe('balance', () => {
  it('times the lift and ends when the foot comes down', () => {
    // 1 s standing, 6 s on the left leg (right foot up), then foot down for 2 s.
    const run = frames(90, (i) => front({ liftRight: i >= 10 && i < 70 ? 0.08 : 0 }), 100);
    const r = analyzeStep('balance-left', run);
    const hold = r.metrics.find((m) => m.id === 'balanceLeft')!;
    expect(hold.value).toBeGreaterThan(5.5);
    expect(hold.value).toBeLessThan(6.5);
    expect(liveProgress(stepById('balance-left'), run, 9000).done).toBe(true);
    // Lifting the wrong foot is not a left-leg stand.
    const wrong = analyzeStep(
      'balance-left',
      frames(60, () => front({ liftLeft: 0.08 }), 100),
    );
    expect(wrong.metrics[0].value).toBe(0);
  });
});

describe('toe-touch', () => {
  it('measures reach toward the floor', () => {
    const toes = analyzeStep(
      'fold',
      frames(20, () => side({ fold: true, wristY: 0.9 })),
    );
    const knees = analyzeStep(
      'fold',
      frames(20, () => side({ fold: true, wristY: 0.72 })),
    );
    expect(toes.metrics[0].value).toBeCloseTo(100, 0);
    expect(toes.metrics[0].score).toBe(100);
    expect(knees.metrics[0].score).toBeLessThan(toes.metrics[0].score);
  });
});

describe('plank', () => {
  const plank = (hipY: number): Pts => ({
    [J.lShoulder]: [0.3, 0.6],
    [J.lElbow]: [0.3, 0.72],
    [J.lHip]: [0.55, hipY],
    [J.lKnee]: [0.68, 0.64],
    [J.lAnkle]: [0.8, 0.66],
    [J.lEar]: [0.25, 0.58],
    [J.nose]: [0.22, 0.6],
    [J.rShoulder]: [0.31, 0.6],
    [J.rHip]: [0.56, hipY],
    [J.rKnee]: [0.69, 0.64],
    [J.rAnkle]: [0.81, 0.66],
  });
  it('times a straight plank and flags a sag', () => {
    const straight = analyzeStep(
      'plank',
      frames(100, () => plank(0.63), 100),
    );
    expect(straight.metrics.find((m) => m.id === 'plankHold')!.value).toBeGreaterThan(9.5);
    expect(straight.metrics.find((m) => m.id === 'plankLine')!.score).toBe(100);
    const sag = analyzeStep(
      'plank',
      frames(100, () => plank(0.7), 100),
    );
    expect(sag.metrics.find((m) => m.id === 'plankLine')!.detail).toBe('Hips sag down');
  });
});

describe('report', () => {
  const results = [
    analyzeStep(
      'posture-front',
      frames(20, () => front({ shoulderDrop: 0.03 })),
    ),
    analyzeStep(
      'reach',
      frames(20, () => front({ wristsUp: true })),
    ),
    analyzeStep(
      'balance-left',
      frames(120, (i) => front({ liftRight: i < 110 ? 0.08 : 0 }), 100),
    ),
    analyzeStep(
      'balance-right',
      frames(60, (i) => front({ liftLeft: i < 10 ? 0.08 : 0 }), 100),
    ),
    { id: 'plank' as const, status: 'skipped' as const, metrics: [], frames: 0 },
  ];
  const report = buildReport(results, new Date('2026-12-06T10:00:00Z'));
  it('scores categories and overall', () => {
    expect(report.overall).toBeGreaterThan(0);
    expect(report.overall).toBeLessThanOrEqual(100);
    expect(report.categories.find((c) => c.id === 'strength')!.score).toBeNull();
    expect(report.skipped).toEqual(['plank']);
  });
  it('turns weak metrics into priorities with fixes', () => {
    const titles = report.priorities.map((p) => p.title);
    expect(titles).toContain('Uneven shoulders');
    expect(titles).toContain('One leg balances worse');
    expect(report.priorities.every((p) => p.fixes.length > 0)).toBe(true);
    expect(report.summary).toContain(`${report.overall}/100`);
  });
  it('writes a shareable message and a snapshot', () => {
    expect(reportMessage(report)).toMatch(/Geez Fitness Check: \d+\/100/);
    const snap = parseSnapshot(JSON.stringify(snapshotOf(report)));
    expect(snap?.overall).toBe(report.overall);
    expect(parseSnapshot('not json')).toBeNull();
  });
  it('handles an empty scan', () => {
    const empty = buildReport([]);
    expect(empty.overall).toBe(0);
    expect(empty.summary).toMatch(/Not enough/);
  });
  it('gives BMI context only for plausible inputs', () => {
    expect(bodyContext({ heightCm: 175, weightKg: 70 })).toEqual({
      bmi: 22.9,
      band: 'Healthy range',
    });
    expect(bodyContext({ heightCm: 17, weightKg: 70 })).toBeNull();
  });
});
