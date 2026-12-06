/**
 * Geez Body Scan: a guided, camera-only fitness check anyone can run before their first
 * session. Eight short tests (posture front and side, overhead reach, a 30-second squat test,
 * single-leg balance on each side, a toe-touch and a plank) are measured from on-device pose
 * landmarks and turned into a scored report with findings and fixes.
 *
 * Pure and deterministic: the component feeds observed frames in, this module decides
 * framing, live progress, metrics, scores and the report, so all of it is unit tested.
 * Measurements are 2D estimates from one camera for a coaching conversation. They are not
 * clinical measures and are labelled that way wherever they are shown.
 */
import { jointAngle } from './pose-geometry';

export type Landmark = { x: number; y: number; z?: number; visibility?: number; presence?: number };
/** One observed frame: normalised landmarks of one person plus the analysed image size. */
export type ScanFrame = { t: number; pose: Landmark[]; width: number; height: number };

/** MediaPipe pose landmark indices (anatomical sides). */
export const J = {
  nose: 0,
  lEye: 2,
  rEye: 5,
  lEar: 7,
  rEar: 8,
  lShoulder: 11,
  rShoulder: 12,
  lElbow: 13,
  rElbow: 14,
  lWrist: 15,
  rWrist: 16,
  lHip: 23,
  rHip: 24,
  lKnee: 25,
  rKnee: 26,
  lAnkle: 27,
  rAnkle: 28,
  lHeel: 29,
  rHeel: 30,
  lToe: 31,
  rToe: 32,
} as const;

export type StepId =
  | 'posture-front'
  | 'posture-side'
  | 'reach'
  | 'squat'
  | 'balance-left'
  | 'balance-right'
  | 'fold'
  | 'plank';
export type CategoryId = 'posture' | 'mobility' | 'balance' | 'strength';
type View = 'front' | 'side' | 'plank';

export type ScanStep = {
  id: StepId;
  title: string;
  /** What it tells you, one line. */
  measures: string;
  view: View;
  /** Longest capture in seconds. */
  seconds: number;
  /** Setup line shown while the visitor gets into position. */
  setup: string;
  /** Short coaching cue shown in large type during the capture. */
  cue: string;
  /** Plain steps for the guide card. */
  how: string[];
  /** Optional steps can be skipped without a warning (floor work). */
  optional?: boolean;
};

export const SCAN_STEPS: ScanStep[] = [
  {
    id: 'posture-front',
    title: 'Posture · front',
    measures: 'Shoulder and hip level, head tilt, weight shift and knee line',
    view: 'front',
    seconds: 4,
    setup: 'Face the camera, feet hip-width apart, arms relaxed by your sides.',
    cue: 'Stand tall and still',
    how: [
      'Prop your phone or laptop at waist height, 2–3 m away.',
      'Face the camera with your whole body in the frame.',
      'Stand naturally, arms by your sides. Breathe and hold still.',
    ],
  },
  {
    id: 'posture-side',
    title: 'Posture · side',
    measures: 'Forward head, rounded shoulders and hip sway',
    view: 'side',
    seconds: 4,
    setup: 'Turn sideways so one shoulder points at the camera.',
    cue: 'Stand tall, look straight ahead',
    how: [
      'Turn 90° so your side faces the camera.',
      'Look straight ahead, not at the screen.',
      'Stand the way you usually stand and hold still.',
    ],
  },
  {
    id: 'reach',
    title: 'Overhead reach',
    measures: 'Shoulder mobility on each side and left–right balance',
    view: 'front',
    seconds: 6,
    setup: 'Face the camera again, arms by your sides.',
    cue: 'Arms up overhead, biceps by your ears',
    how: [
      'Face the camera, feet hip-width apart.',
      'Raise both arms slowly up the sides and overhead, elbows straight.',
      'Reach as high as is comfortable and hold at the top.',
    ],
  },
  {
    id: 'squat',
    title: '30-second squat test',
    measures: 'Leg endurance, squat depth, knee tracking and side-to-side shift',
    view: 'front',
    seconds: 30,
    setup: 'Face the camera, feet shoulder-width, arms out in front.',
    cue: 'Squat! As many good reps as you can',
    how: [
      'Face the camera with feet shoulder-width apart.',
      'Sit your hips down to thigh-parallel if you can, then stand fully.',
      'Keep going at a steady pace for 30 seconds. Stop if anything hurts.',
    ],
  },
  {
    id: 'balance-left',
    title: 'Balance · left leg',
    measures: 'How long you hold a single-leg stand on your left leg, and how much you sway',
    view: 'front',
    seconds: 30,
    setup: 'Face the camera, hands on hips. Stand near a wall for safety.',
    cue: 'Lift your RIGHT foot, stand on your left',
    how: [
      'Face the camera with hands on your hips, near a wall or chair.',
      'Lift your right foot off the floor and balance on your left leg.',
      'Hold up to 30 seconds. Putting the foot down ends the test.',
    ],
  },
  {
    id: 'balance-right',
    title: 'Balance · right leg',
    measures: 'How long you hold a single-leg stand on your right leg, and how much you sway',
    view: 'front',
    seconds: 30,
    setup: 'Face the camera, hands on hips.',
    cue: 'Lift your LEFT foot, stand on your right',
    how: [
      'Same as before, other side.',
      'Lift your left foot off the floor and balance on your right leg.',
      'Hold up to 30 seconds. Putting the foot down ends the test.',
    ],
  },
  {
    id: 'fold',
    title: 'Toe-touch reach',
    measures: 'Hamstring and lower-back flexibility',
    view: 'side',
    seconds: 6,
    setup: 'Turn sideways to the camera, feet together.',
    cue: 'Knees straight, reach down slowly',
    how: [
      'Stand side-on to the camera with your feet together.',
      'Keep your knees straight and fold forward slowly, reaching for your toes.',
      'Go only as far as is comfortable and hold for two breaths. No bouncing.',
    ],
  },
  {
    id: 'plank',
    title: 'Plank hold',
    measures: 'Core endurance and body-line control',
    view: 'plank',
    seconds: 60,
    setup: 'Lower the camera to the floor, side-on. Get into a forearm plank.',
    cue: 'Hold a straight line, head to heels',
    how: [
      'Put the camera on the floor about 2 m away, side-on to you.',
      'Forearms under shoulders, legs straight, body in one line.',
      'The timer starts when you are in position. Hold up to 60 seconds.',
    ],
    optional: true,
  },
];

export const stepById = (id: StepId) => SCAN_STEPS.find((step) => step.id === id)!;

// ---------- geometry helpers ----------

type P = { x: number; y: number };
const MIN_VIS = 0.5;
const visible = (p: Landmark | undefined, min = MIN_VIS): p is Landmark =>
  !!p &&
  Number.isFinite(p.x) &&
  Number.isFinite(p.y) &&
  Math.min(p.visibility ?? 1, p.presence ?? 1) >= min;
/** Pixel position: angles and ratios must use the image's real aspect ratio. */
const px = (f: ScanFrame, i: number): P => ({
  x: f.pose[i].x * f.width,
  y: f.pose[i].y * f.height,
});
const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const deg = (rad: number) => (rad * 180) / Math.PI;
const all = (f: ScanFrame, ids: readonly number[], min = MIN_VIS) =>
  ids.every((i) => visible(f.pose[i], min));
const angle = (a: P, b: P, c: P) => jointAngle(a, b, c) ?? NaN;

export function median(values: number[]) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}
export function percentile(values: number[], q: number) {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  return v[Math.min(v.length - 1, Math.max(0, Math.round(q * (v.length - 1))))];
}
function std(values: number[]) {
  const v = values.filter(Number.isFinite);
  if (v.length < 2) return NaN;
  const mean = v.reduce((s, x) => s + x, 0) / v.length;
  return Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / v.length);
}
/** Tilt of the line a→b from horizontal, 0–90°. */
const tilt = (a: P, b: P) => deg(Math.atan2(Math.abs(a.y - b.y), Math.abs(a.x - b.x) || 1e-6));

/** Which anatomical side faces a side-on camera, and which way the person faces. */
export function sideView(f: ScanFrame) {
  const score = (ids: number[]) =>
    ids.reduce((s, i) => s + Math.min(f.pose[i]?.visibility ?? 0, f.pose[i]?.presence ?? 1), 0);
  const left = score([J.lEar, J.lShoulder, J.lHip, J.lKnee, J.lAnkle]);
  const right = score([J.rEar, J.rShoulder, J.rHip, J.rKnee, J.rAnkle]);
  const s =
    left >= right
      ? {
          ear: J.lEar,
          shoulder: J.lShoulder,
          elbow: J.lElbow,
          wrist: J.lWrist,
          hip: J.lHip,
          knee: J.lKnee,
          ankle: J.lAnkle,
          heel: J.lHeel,
          toe: J.lToe,
        }
      : {
          ear: J.rEar,
          shoulder: J.rShoulder,
          elbow: J.rElbow,
          wrist: J.rWrist,
          hip: J.rHip,
          knee: J.rKnee,
          ankle: J.rAnkle,
          heel: J.rHeel,
          toe: J.rToe,
        };
  // The nose sits ahead of the ear in the direction the person faces (+1 right, -1 left).
  const nose = f.pose[J.nose];
  const ear = f.pose[s.ear];
  const toe = f.pose[s.toe];
  const heel = f.pose[s.heel];
  let facing = 1;
  if (visible(nose, 0.3) && visible(ear, 0.3)) facing = nose.x >= ear.x ? 1 : -1;
  else if (visible(toe, 0.3) && visible(heel, 0.3)) facing = toe.x >= heel.x ? 1 : -1;
  return { ...s, facing };
}

/** Shoulder width over torso length: about 0.6–0.9 facing the camera, under 0.3 side-on. */
export function facingRatio(f: ScanFrame) {
  const ls = px(f, J.lShoulder),
    rs = px(f, J.rShoulder),
    lh = px(f, J.lHip),
    rh = px(f, J.rHip);
  const torso = dist(mid(ls, rs), mid(lh, rh));
  return torso > 1 ? Math.abs(ls.x - rs.x) / torso : NaN;
}

// ---------- framing ----------

export type Framing = { ok: boolean; hint: string };
const CORE = [J.lShoulder, J.rShoulder, J.lHip, J.rHip];
const LEGS = [J.lKnee, J.rKnee, J.lAnkle, J.rAnkle];

/**
 * Can this step be measured from this frame? If not, the one thing to change.
 *
 * `holding` is true once the countdown or capture has started: the same checks then use looser
 * limits (hysteresis), so normal wobble and landmark noise do not throw the person back to the
 * start, while getting into position still needs a clear view.
 *
 * Side views only need the side facing the camera: the far shoulder, hip, knee and ankle are
 * hidden behind the body, and the pose model reports them with low visibility.
 */
export function checkFraming(step: ScanStep, f: ScanFrame | null, holding = false): Framing {
  if (!f || f.pose.length < 33) return { ok: false, hint: 'Step into the frame' };
  const loose = holding ? 0.15 : 0;
  const inside = (i: number) => {
    const p = f.pose[i];
    return p.x > 0.01 && p.x < 0.99 && p.y > 0.01 && p.y < 0.995;
  };
  if (step.view === 'plank') {
    const s = sideView(f);
    if (!all(f, [s.shoulder, s.hip, s.ankle], 0.4 - loose))
      return { ok: false, hint: 'Move back so shoulders to feet are in view' };
    const sh = px(f, s.shoulder),
      an = px(f, s.ankle);
    if (Math.abs(sh.y - an.y) > Math.abs(sh.x - an.x) * (holding ? 0.9 : 0.7))
      return { ok: false, hint: 'Get into your plank, side-on to the camera' };
    return { ok: true, hint: 'Hold it!' };
  }
  const side = step.view === 'side';
  const near = sideView(f);
  const body = side ? [near.shoulder, near.hip] : CORE;
  const legs = side ? [near.knee, near.ankle] : LEGS;
  if (!all(f, body, MIN_VIS - loose))
    return { ok: false, hint: 'Step back so your whole body is in view' };
  if (!all(f, legs, 0.45 - loose) || !legs.every(inside))
    return { ok: false, hint: 'Step back or tilt the camera down until your feet are in view' };
  // In profile the near ear is as good as the nose for "head in view".
  const head = [J.nose, ...(side ? [near.ear] : [])].find(
    (i) => visible(f.pose[i], 0.4 - loose) && inside(i),
  );
  if (head === undefined)
    return { ok: false, hint: 'Step back or tilt the camera up so your head is in view' };
  const top = f.pose[head].y;
  const bottom = side ? f.pose[near.ankle].y : Math.max(f.pose[J.lAnkle].y, f.pose[J.rAnkle].y);
  if (bottom - top < (holding ? 0.3 : 0.4))
    return { ok: false, hint: 'Come a little closer to the camera' };
  const ratio = facingRatio(f);
  if (step.view === 'front' && !(ratio > (holding ? 0.32 : 0.42)))
    return { ok: false, hint: 'Turn to face the camera' };
  if (side && !(ratio < (holding ? 0.5 : 0.38)))
    return { ok: false, hint: 'Turn sideways, one shoulder to the camera' };
  return { ok: true, hint: holding ? 'Hold still' : 'Perfect, hold that position' };
}

// ---------- scoring ----------

/** 100 at or under `good`, 40 at `bad`, continuing linearly, clamped to 5..100. */
export function lowerIsBetter(value: number, good: number, bad: number) {
  if (!Number.isFinite(value)) return NaN;
  const score = 100 - ((value - good) / (bad - good)) * 60;
  return Math.round(Math.max(5, Math.min(100, score)));
}
/** 100 at or over `good`, 40 at `bad`. */
export function higherIsBetter(value: number, good: number, bad: number) {
  if (!Number.isFinite(value)) return NaN;
  const score = 100 - ((good - value) / (good - bad)) * 60;
  return Math.round(Math.max(5, Math.min(100, score)));
}
export type Rating = 'excellent' | 'good' | 'fair' | 'work';
export const RATING_LABEL: Record<Rating, string> = {
  excellent: 'Excellent',
  good: 'Good',
  fair: 'Fair',
  work: 'Needs work',
};
export const rating = (score: number): Rating =>
  score >= 85 ? 'excellent' : score >= 70 ? 'good' : score >= 50 ? 'fair' : 'work';

export type MetricId =
  | 'shoulderLevel'
  | 'hipLevel'
  | 'headTilt'
  | 'weightShift'
  | 'kneeLine'
  | 'forwardHead'
  | 'shoulderPosition'
  | 'hipSway'
  | 'overheadReach'
  | 'reachSymmetry'
  | 'squatReps'
  | 'squatDepth'
  | 'kneeTracking'
  | 'squatShift'
  | 'balanceLeft'
  | 'balanceRight'
  | 'balanceSymmetry'
  | 'toeTouch'
  | 'plankHold'
  | 'plankLine';

export type Metric = {
  id: MetricId;
  label: string;
  /** The measured value, in `unit`. */
  value: number;
  unit: string;
  /** What the value means in words, e.g. "Left shoulder lower". */
  detail: string;
  score: number;
  category: CategoryId;
};

export type StepResult = {
  id: StepId;
  status: 'done' | 'skipped' | 'unclear';
  metrics: Metric[];
  /** Observed frames used. */
  frames: number;
  note?: string;
};

const round1 = (v: number) => Math.round(v * 10) / 10;
const metric = (
  id: MetricId,
  label: string,
  value: number,
  unit: string,
  detail: string,
  score: number,
  category: CategoryId,
): Metric => ({ id, label, value: round1(value), unit, detail, score, category });

const MIN_FRAMES = 8;
const unclear = (id: StepId, frames: number, note: string): StepResult => ({
  id,
  status: 'unclear',
  metrics: [],
  frames,
  note,
});

// ---------- live progress ----------

export type Live = {
  /** Large readout during the capture, e.g. "12 reps" or "18 s". */
  readout: string;
  /** 0..1 progress for the ring. */
  progress: number;
  /** The step has enough evidence to finish now. */
  done: boolean;
};

/** Squat reps from hip drop relative to the standing thigh length (front view). */
export function squatReps(frames: ScanFrame[]) {
  const ids = [J.lHip, J.rHip, J.lKnee, J.rKnee, J.lAnkle, J.rAnkle];
  const usable = frames.filter((f) => all(f, ids, 0.45));
  const reps: { depth: number; kneeRatio: number; shift: number; at: number }[] = [];
  if (usable.length < 3) return { reps, usable };
  const hipY = (f: ScanFrame) => mid(px(f, J.lHip), px(f, J.rHip)).y;
  const kneeY = (f: ScanFrame) => mid(px(f, J.lKnee), px(f, J.rKnee)).y;
  const head = usable.slice(0, Math.min(8, usable.length));
  let baseHip = median(head.map(hipY));
  const thigh = median(head.map((f) => kneeY(f) - hipY(f)));
  if (!(thigh > 5)) return { reps, usable };
  let down = false;
  let deepest = 0;
  let bottom: ScanFrame | null = null;
  let minKneeRatio = Infinity;
  for (const f of usable) {
    const depth = (hipY(f) - baseHip) / thigh;
    if (!down) {
      // Standing: follow the tallest stance so a small step does not fake depth.
      if (depth < 0) baseHip = hipY(f);
      if (depth > 0.35) {
        down = true;
        deepest = depth;
        bottom = f;
        minKneeRatio = Infinity;
      }
    }
    if (down) {
      const knees = Math.abs(px(f, J.lKnee).x - px(f, J.rKnee).x);
      const ankles = Math.abs(px(f, J.lAnkle).x - px(f, J.rAnkle).x);
      if (ankles > 1) minKneeRatio = Math.min(minKneeRatio, knees / ankles);
      if (depth > deepest) {
        deepest = depth;
        bottom = f;
      }
      if (depth < 0.15 && bottom) {
        const hips = mid(px(bottom, J.lHip), px(bottom, J.rHip));
        const feet = mid(px(bottom, J.lAnkle), px(bottom, J.rAnkle));
        const hipWidth = dist(px(bottom, J.lHip), px(bottom, J.rHip)) || 1;
        reps.push({
          depth: deepest,
          kneeRatio: Number.isFinite(minKneeRatio) ? minKneeRatio : NaN,
          shift: (hips.x - feet.x) / hipWidth,
          at: f.t,
        });
        down = false;
        bottom = null;
      }
    }
  }
  return { reps, usable };
}

/** Longest run where `ok` holds, bridging gaps shorter than `gapMs`. Seconds. */
function longestRun(frames: ScanFrame[], ok: (f: ScanFrame) => boolean, gapMs: number) {
  let best = 0;
  let start: number | null = null;
  let lastOk = -Infinity;
  let current = 0;
  for (const f of frames) {
    if (ok(f)) {
      if (start === null || f.t - lastOk > gapMs) start = f.t;
      lastOk = f.t;
      current = (f.t - start) / 1000;
      best = Math.max(best, current);
    }
  }
  const endedAt = lastOk;
  return { best, current, lastOkAt: endedAt };
}

/** The lifted foot for a single-leg stand: standing on the left lifts the right ankle. */
function balanceLift(id: 'balance-left' | 'balance-right') {
  return id === 'balance-left'
    ? { lift: J.rAnkle, stand: J.lAnkle, hip: J.lHip }
    : { lift: J.lAnkle, stand: J.rAnkle, hip: J.rHip };
}
function footLifted(f: ScanFrame, id: 'balance-left' | 'balance-right') {
  const { lift, stand, hip } = balanceLift(id);
  if (!all(f, [lift, stand, hip], 0.4)) return false;
  const leg = dist(px(f, hip), px(f, stand));
  return leg > 1 && (px(f, stand).y - px(f, lift).y) / leg > 0.08;
}

function plankLine(f: ScanFrame) {
  const s = sideView(f);
  if (!all(f, [s.shoulder, s.hip, s.ankle], 0.4)) return null;
  const sh = px(f, s.shoulder),
    hip = px(f, s.hip),
    an = px(f, s.ankle);
  const horizontal = Math.abs(sh.y - an.y) <= Math.abs(sh.x - an.x) * 0.7;
  const bend = 180 - angle(sh, hip, an);
  // Hip above the shoulder–ankle line (smaller y) is a pike; below is a sag.
  const lineY = sh.y + ((an.y - sh.y) * (hip.x - sh.x)) / (an.x - sh.x || 1e-6);
  return { horizontal, bend, pike: hip.y < lineY };
}
const inPlank = (f: ScanFrame) => {
  const line = plankLine(f);
  return !!line && line.horizontal && line.bend < 25;
};

/** Live readout and early finish for the step being captured. */
export function liveProgress(step: ScanStep, frames: ScanFrame[], elapsedMs: number): Live {
  const time = Math.min(1, elapsedMs / (step.seconds * 1000));
  const left = Math.max(0, Math.ceil(step.seconds - elapsedMs / 1000));
  switch (step.id) {
    case 'squat': {
      const n = squatReps(frames).reps.length;
      return { readout: `${n} ${n === 1 ? 'rep' : 'reps'}`, progress: time, done: time >= 1 };
    }
    case 'balance-left':
    case 'balance-right': {
      const id = step.id;
      const run = longestRun(frames, (f) => footLifted(f, id), 300);
      const last = frames.at(-1);
      // Once the foot has been up for a second, putting it down for 1.2 s ends the test.
      const dropped = run.best >= 1 && !!last && last.t - run.lastOkAt > 1200;
      return {
        readout: run.best > 0 ? `${Math.floor(run.current || run.best)} s` : 'Lift your foot',
        progress: Math.max(time, Math.min(1, run.best / step.seconds)),
        done: time >= 1 || dropped || run.best >= step.seconds,
      };
    }
    case 'plank': {
      const run = longestRun(frames, inPlank, 500);
      const last = frames.at(-1);
      const dropped = run.best >= 3 && !!last && last.t - run.lastOkAt > 2000;
      return {
        readout: `${Math.floor(run.current || run.best)} s`,
        progress: Math.max(time, Math.min(1, run.best / step.seconds)),
        done: time >= 1 || dropped || run.best >= step.seconds,
      };
    }
    default:
      return { readout: `${left}`, progress: time, done: time >= 1 };
  }
}

// ---------- per-step analysis ----------

function postureFront(frames: ScanFrame[]): StepResult {
  const ids = [...CORE, ...LEGS];
  // Only frames that really face the camera: a half-turn skews every left-right comparison.
  const use = frames.filter((f) => all(f, ids) && facingRatio(f) > 0.32);
  if (use.length < MIN_FRAMES)
    return unclear('posture-front', use.length, 'Your whole body was not clearly in view.');
  const signedShoulder: number[] = [];
  const signedHip: number[] = [];
  const head: number[] = [];
  const shift: number[] = [];
  const kneeL: number[] = [];
  const kneeR: number[] = [];
  for (const f of use) {
    const ls = px(f, J.lShoulder),
      rs = px(f, J.rShoulder),
      lh = px(f, J.lHip),
      rh = px(f, J.rHip);
    // Positive when the left side sits lower (larger y) in the image.
    signedShoulder.push(Math.sign(ls.y - rs.y) * tilt(ls, rs));
    signedHip.push(Math.sign(lh.y - rh.y) * tilt(lh, rh));
    const earPair = all(f, [J.lEar, J.rEar], 0.4)
      ? [J.lEar, J.rEar]
      : all(f, [J.lEye, J.rEye], 0.4)
        ? [J.lEye, J.rEye]
        : null;
    if (earPair) head.push(tilt(px(f, earPair[0]), px(f, earPair[1])));
    const shoulderWidth = dist(ls, rs) || 1;
    const feet = mid(px(f, J.lAnkle), px(f, J.rAnkle));
    shift.push(((mid(ls, rs).x - feet.x) / shoulderWidth) * 100);
    const hipWidth = dist(lh, rh) || 1;
    const midX = mid(lh, rh).x;
    // Perpendicular offset of each knee from its hip–ankle line, + toward the midline.
    for (const [hip, knee, ankle, out] of [
      [lh, px(f, J.lKnee), px(f, J.lAnkle), kneeL],
      [rh, px(f, J.rKnee), px(f, J.rAnkle), kneeR],
    ] as const) {
      const len = dist(hip, ankle) || 1;
      const cross =
        ((ankle.x - hip.x) * (knee.y - hip.y) - (ankle.y - hip.y) * (knee.x - hip.x)) / len;
      const lineX = hip.x + ((ankle.x - hip.x) * (knee.y - hip.y)) / (ankle.y - hip.y || 1e-6);
      const inward = Math.abs(knee.x - midX) < Math.abs(lineX - midX) ? 1 : -1;
      out.push((inward * Math.abs(cross) * 100) / hipWidth);
    }
  }
  const shoulder = median(signedShoulder);
  const hip = median(signedHip);
  const headTilt = median(head);
  const weight = median(shift);
  const kl = median(kneeL),
    kr = median(kneeR);
  const knee = Math.abs(kl) >= Math.abs(kr) ? kl : kr;
  const kneeSide = Math.abs(kl) >= Math.abs(kr) ? 'Left' : 'Right';
  const lower = (v: number, part: string) =>
    Math.abs(v) < 1.5
      ? `${part[0].toUpperCase()}${part.slice(1)}s level`
      : `${v > 0 ? 'Left' : 'Right'} ${part} lower`;
  const metrics = [
    metric(
      'shoulderLevel',
      'Shoulder level',
      Math.abs(shoulder),
      '°',
      lower(shoulder, 'shoulder'),
      lowerIsBetter(Math.abs(shoulder), 1.5, 5),
      'posture',
    ),
    metric(
      'hipLevel',
      'Hip level',
      Math.abs(hip),
      '°',
      lower(hip, 'hip'),
      lowerIsBetter(Math.abs(hip), 1.5, 5),
      'posture',
    ),
    metric(
      'weightShift',
      'Weight shift',
      Math.abs(weight),
      '%',
      Math.abs(weight) < 5
        ? 'Centred over your feet'
        : `Upper body shifted toward your ${weight > 0 ? 'left' : 'right'}`,
      lowerIsBetter(Math.abs(weight), 5, 18),
      'posture',
    ),
    metric(
      'kneeLine',
      'Knee line',
      Math.abs(knee),
      '%',
      Math.abs(knee) < 8
        ? 'Knees in line with hips and ankles'
        : `${kneeSide} knee drifts ${knee > 0 ? 'inward' : 'outward'}`,
      lowerIsBetter(Math.abs(knee), 8, 22),
      'posture',
    ),
  ];
  if (Number.isFinite(headTilt))
    metrics.splice(
      2,
      0,
      metric(
        'headTilt',
        'Head tilt',
        headTilt,
        '°',
        headTilt < 2 ? 'Head level' : 'Head tilted to one side',
        lowerIsBetter(headTilt, 2, 7),
        'posture',
      ),
    );
  return { id: 'posture-front', status: 'done', metrics, frames: use.length };
}

function postureSide(frames: ScanFrame[]): StepResult {
  const head: number[] = [];
  const shoulder: number[] = [];
  const sway: number[] = [];
  let used = 0;
  for (const f of frames) {
    const s = sideView(f);
    // A true profile only: a half-turn hides how far the head and shoulders sit forward.
    if (!all(f, [s.ear, s.shoulder, s.hip, s.ankle], 0.45) || !(facingRatio(f) < 0.5)) continue;
    used += 1;
    const ear = px(f, s.ear),
      sh = px(f, s.shoulder),
      hip = px(f, s.hip),
      an = px(f, s.ankle);
    // Forward head: angle of shoulder→ear from vertical, positive in the facing direction.
    head.push(deg(Math.atan2((ear.x - sh.x) * s.facing, sh.y - ear.y)));
    const torso = dist(sh, hip) || 1;
    shoulder.push((((sh.x - hip.x) * s.facing) / torso) * 100);
    const leg = dist(hip, an) || 1;
    sway.push((((hip.x - an.x) * s.facing) / leg) * 100);
  }
  if (used < MIN_FRAMES)
    return unclear('posture-side', used, 'Your side profile was not clearly in view.');
  const fh = median(head),
    sp = median(shoulder),
    hs = median(sway);
  return {
    id: 'posture-side',
    status: 'done',
    frames: used,
    metrics: [
      metric(
        'forwardHead',
        'Forward head',
        Math.max(0, fh),
        '°',
        fh < 15 ? 'Ear stacked over shoulder' : 'Head pokes forward of the shoulders',
        lowerIsBetter(Math.max(0, fh), 15, 32),
        'posture',
      ),
      metric(
        'shoulderPosition',
        'Shoulder position',
        Math.abs(sp),
        '%',
        Math.abs(sp) < 8
          ? 'Shoulders stacked over hips'
          : sp > 0
            ? 'Shoulders rounded forward of the hips'
            : 'Upper body leaning back',
        lowerIsBetter(Math.abs(sp), 8, 22),
        'posture',
      ),
      metric(
        'hipSway',
        'Hip sway',
        Math.abs(hs),
        '%',
        Math.abs(hs) < 6
          ? 'Hips stacked over ankles'
          : hs > 0
            ? 'Hips pushed forward (sway-back)'
            : 'Hips sitting back behind the ankles',
        lowerIsBetter(Math.abs(hs), 6, 16),
        'posture',
      ),
    ],
  };
}

function reach(frames: ScanFrame[]): StepResult {
  const left: number[] = [];
  const right: number[] = [];
  let used = 0;
  for (const f of frames) {
    if (!all(f, [J.lShoulder, J.rShoulder, J.lHip, J.rHip])) continue;
    used += 1;
    if (visible(f.pose[J.lWrist], 0.4))
      left.push(angle(px(f, J.lHip), px(f, J.lShoulder), px(f, J.lWrist)));
    if (visible(f.pose[J.rWrist], 0.4))
      right.push(angle(px(f, J.rHip), px(f, J.rShoulder), px(f, J.rWrist)));
  }
  if (used < MIN_FRAMES || left.length < 4 || right.length < 4)
    return unclear('reach', used, 'Both arms need to stay in view, including your hands.');
  // The top of the reach, robust to a single outlier frame.
  const l = percentile(left, 0.85),
    r = percentile(right, 0.85);
  const low = Math.min(l, r);
  const gap = Math.abs(l - r);
  return {
    id: 'reach',
    status: 'done',
    frames: used,
    metrics: [
      metric(
        'overheadReach',
        'Overhead reach',
        low,
        '°',
        `Left ${Math.round(l)}° · right ${Math.round(r)}°`,
        higherIsBetter(low, 170, 140),
        'mobility',
      ),
      metric(
        'reachSymmetry',
        'Reach symmetry',
        gap,
        '°',
        gap < 5 ? 'Both arms reach evenly' : `${l < r ? 'Left' : 'Right'} arm reaches less`,
        lowerIsBetter(gap, 5, 15),
        'mobility',
      ),
    ],
  };
}

function squat(frames: ScanFrame[]): StepResult {
  const { reps, usable } = squatReps(frames);
  if (usable.length < MIN_FRAMES)
    return unclear('squat', usable.length, 'Hips, knees and feet need to stay in view.');
  const count = reps.length;
  const metrics = [
    metric(
      'squatReps',
      'Squats in 30 s',
      count,
      'reps',
      count >= 20 ? 'Strong leg endurance' : count >= 12 ? 'A solid base' : 'Room to build',
      higherIsBetter(count, 22, 10),
      'strength',
    ),
  ];
  if (count >= 1) {
    const depth = median(reps.map((r) => r.depth * 100));
    const knee = median(reps.map((r) => r.kneeRatio));
    const shift = median(reps.map((r) => r.shift * 100));
    metrics.push(
      metric(
        'squatDepth',
        'Squat depth',
        depth,
        '%',
        depth >= 90 ? 'Thighs to parallel or below' : 'Above parallel',
        higherIsBetter(depth, 90, 50),
        'mobility',
      ),
    );
    if (Number.isFinite(knee))
      metrics.push(
        metric(
          'kneeTracking',
          'Knee tracking',
          knee * 100,
          '%',
          knee >= 0.9 ? 'Knees track over your toes' : 'Knees cave inward at the bottom',
          higherIsBetter(knee * 100, 95, 75),
          'balance',
        ),
      );
    metrics.push(
      metric(
        'squatShift',
        'Side shift',
        Math.abs(shift),
        '%',
        Math.abs(shift) < 8
          ? 'Even between both legs'
          : `Hips drift toward your ${shift > 0 ? 'left' : 'right'} side`,
        lowerIsBetter(Math.abs(shift), 8, 22),
        'balance',
      ),
    );
  }
  return {
    id: 'squat',
    status: 'done',
    frames: usable.length,
    metrics,
    note: count === 0 ? 'No full squats were seen: sit a little lower next time.' : undefined,
  };
}

function balance(id: 'balance-left' | 'balance-right', frames: ScanFrame[]): StepResult {
  const { hip } = balanceLift(id);
  const use = frames.filter((f) => all(f, [J.lHip, J.rHip, hip], 0.45));
  if (use.length < MIN_FRAMES)
    return unclear(id, use.length, 'Your hips and feet need to stay in view.');
  const run = longestRun(use, (f) => footLifted(f, id), 300);
  const lifted = use.filter((f) => footLifted(f, id));
  const hipWidth = median(lifted.map((f) => dist(px(f, J.lHip), px(f, J.rHip))));
  const sway =
    (std(lifted.map((f) => mid(px(f, J.lHip), px(f, J.rHip)).x)) / (hipWidth || 1)) * 100;
  const hold = Math.min(30, run.best);
  // Hold time carries the score; heavy sway costs up to 20 points.
  const swayPenalty = Number.isFinite(sway) ? Math.min(20, Math.max(0, (sway - 6) * 2)) : 0;
  const side = id === 'balance-left' ? 'left' : 'right';
  return {
    id,
    status: 'done',
    frames: use.length,
    metrics: [
      metric(
        id === 'balance-left' ? 'balanceLeft' : 'balanceRight',
        `Balance · ${side} leg`,
        hold,
        's',
        hold >= 30
          ? `Full 30 s${Number.isFinite(sway) && sway > 10 ? ' with some sway' : ', steady'}`
          : hold < 1
            ? 'Foot was not lifted clearly'
            : `Held ${Math.round(hold)} s`,
        Math.max(5, Math.round(higherIsBetter(hold, 30, 8) - swayPenalty)),
        'balance',
      ),
    ],
  };
}

function fold(frames: ScanFrame[]): StepResult {
  const reachPct: number[] = [];
  const knees: number[] = [];
  let used = 0;
  for (const f of frames) {
    const s = sideView(f);
    if (!all(f, [s.hip, s.knee, s.ankle], 0.45) || !visible(f.pose[s.wrist], 0.35)) continue;
    used += 1;
    const hip = px(f, s.hip),
      an = px(f, s.ankle);
    const span = an.y - hip.y;
    if (span <= 1) continue;
    reachPct.push(((px(f, s.wrist).y - hip.y) / span) * 100);
    knees.push(angle(hip, px(f, s.knee), an));
  }
  if (used < MIN_FRAMES || reachPct.length < 4)
    return unclear('fold', used, 'Keep your hands, hips and feet in view as you fold.');
  // 100% = fingertips level with the ankles; over 100% reaches the floor.
  const best = percentile(reachPct, 0.9);
  const deepIdx = reachPct.indexOf(Math.max(...reachPct));
  const bent = knees[deepIdx] < 155;
  const where =
    best >= 108
      ? 'Palms toward the floor'
      : best >= 95
        ? 'Fingertips to your toes'
        : best >= 75
          ? 'Mid-shin'
          : best >= 55
            ? 'Just below the knees'
            : 'Above the knees';
  return {
    id: 'fold',
    status: 'done',
    frames: used,
    note: bent ? 'Your knees bent during the reach, so the real result may be lower.' : undefined,
    metrics: [
      metric(
        'toeTouch',
        'Toe-touch reach',
        best,
        '%',
        where,
        higherIsBetter(best, 100, 60) - (bent ? 10 : 0),
        'mobility',
      ),
    ],
  };
}

function plank(frames: ScanFrame[]): StepResult {
  const lines = frames.map(plankLine).filter((l): l is NonNullable<typeof l> => !!l);
  if (lines.length < MIN_FRAMES)
    return unclear('plank', lines.length, 'Shoulders, hips and feet need to stay in view.');
  const run = longestRun(frames, inPlank, 500);
  const holding = lines.filter((l) => l.horizontal);
  const bend = median(holding.map((l) => l.bend));
  const pike = holding.filter((l) => l.pike).length > holding.length / 2;
  const hold = Math.min(60, run.best);
  const metrics = [
    metric(
      'plankHold',
      'Plank hold',
      hold,
      's',
      hold >= 60 ? 'Full 60 s' : `Held ${Math.round(hold)} s in good line`,
      higherIsBetter(hold, 60, 15),
      'strength',
    ),
  ];
  if (Number.isFinite(bend))
    metrics.push(
      metric(
        'plankLine',
        'Body line',
        bend,
        '°',
        bend < 8 ? 'Straight line, head to heels' : pike ? 'Hips pike up' : 'Hips sag down',
        lowerIsBetter(bend, 8, 20),
        'strength',
      ),
    );
  return { id: 'plank', status: 'done', frames: lines.length, metrics };
}

/** Turn one step's observed frames into its result. */
export function analyzeStep(id: StepId, frames: ScanFrame[]): StepResult {
  switch (id) {
    case 'posture-front':
      return postureFront(frames);
    case 'posture-side':
      return postureSide(frames);
    case 'reach':
      return reach(frames);
    case 'squat':
      return squat(frames);
    case 'balance-left':
    case 'balance-right':
      return balance(id, frames);
    case 'fold':
      return fold(frames);
    case 'plank':
      return plank(frames);
  }
}

// ---------- the report ----------

export const CATEGORY: Record<CategoryId, { label: string; blurb: string }> = {
  posture: { label: 'Posture', blurb: 'How your body stacks when you stand' },
  mobility: { label: 'Mobility', blurb: 'How freely your shoulders, hips and hamstrings move' },
  balance: { label: 'Balance & control', blurb: 'Single-leg stability and knee control' },
  strength: { label: 'Strength & endurance', blurb: 'Legs and core under fatigue' },
};

export type Fix = { name: string; dose: string };
type Advice = { title: string; why: string; fixes: Fix[] };

/** What a low score means and what to do about it, per metric. */
export const ADVICE: Record<MetricId, Advice> = {
  shoulderLevel: {
    title: 'Uneven shoulders',
    why: 'One shoulder sits lower, often from carrying bags on one side or a stronger side doing more of the work.',
    fixes: [
      { name: 'Side plank, weaker side first', dose: '3 × 20 s each side' },
      { name: 'Single-arm farmer carry', dose: '3 × 20 m each hand' },
      { name: 'Open books (thoracic rotation)', dose: '2 × 8 each side' },
    ],
  },
  hipLevel: {
    title: 'Pelvis not level',
    why: 'A hip sitting higher usually means one side’s glutes and obliques are working harder than the other.',
    fixes: [
      { name: 'Single-leg glute bridge', dose: '3 × 10 each side' },
      { name: 'Side plank', dose: '3 × 20 s each side' },
      { name: 'Lateral lunge', dose: '2 × 8 each side' },
    ],
  },
  headTilt: {
    title: 'Head tilts to one side',
    why: 'A habitual tilt loads one side of the neck more than the other.',
    fixes: [
      { name: 'Chin tucks against a wall', dose: '2 × 10, 3 s hold' },
      { name: 'Gentle side neck stretch', dose: '30 s each side' },
      { name: 'Screen at eye level', dose: 'Every day' },
    ],
  },
  weightShift: {
    title: 'Weight shifted to one side',
    why: 'Standing on one leg more than the other builds uneven strength over time.',
    fixes: [
      { name: 'Single-leg balance, weaker side', dose: '3 × 30 s' },
      { name: 'Step-ups', dose: '3 × 8 each leg' },
      { name: 'Cossack squat', dose: '2 × 6 each side' },
    ],
  },
  kneeLine: {
    title: 'Knees drift off line',
    why: 'Knees that sit inward or outward of the hip–ankle line change how load passes through the knee.',
    fixes: [
      { name: 'Glute bridge with a band above the knees', dose: '3 × 12' },
      { name: 'Lateral band walks', dose: '3 × 10 steps each way' },
      { name: 'Box squat, knees out', dose: '3 × 8' },
    ],
  },
  forwardHead: {
    title: 'Forward head posture',
    why: 'Every few centimetres the head moves forward adds load on the neck and upper back. Phones and laptops are the usual cause.',
    fixes: [
      { name: 'Chin tucks', dose: '3 × 10, 3 s hold' },
      { name: 'Wall slides', dose: '2 × 10' },
      { name: 'Raise your screen to eye level', dose: 'Every day' },
    ],
  },
  shoulderPosition: {
    title: 'Rounded shoulders',
    why: 'Tight chest muscles and a stiff upper back pull the shoulders forward.',
    fixes: [
      { name: 'Band rows or pull-aparts', dose: '3 × 15' },
      { name: 'Doorway chest stretch', dose: '2 × 30 s' },
      { name: 'Thoracic rotation', dose: '2 × 8 each side' },
    ],
  },
  hipSway: {
    title: 'Hip sway',
    why: 'Hips drifting off the ankle line usually means a weak core and tight hip flexors.',
    fixes: [
      { name: 'Dead bug', dose: '3 × 8 each side' },
      { name: 'Glute bridge', dose: '3 × 12' },
      { name: 'Half-kneeling hip flexor stretch', dose: '2 × 30 s each side' },
    ],
  },
  overheadReach: {
    title: 'Limited overhead reach',
    why: 'Arms that stop short of overhead usually mean a stiff upper back and tight lats, which makes pressing riskier.',
    fixes: [
      { name: 'Wall slides', dose: '2 × 10' },
      { name: 'Child’s pose with a side reach', dose: '2 × 30 s each side' },
      { name: 'Thoracic rotation', dose: '2 × 8 each side' },
    ],
  },
  reachSymmetry: {
    title: 'One arm reaches less',
    why: 'A one-sided restriction is worth working on before loading overhead.',
    fixes: [
      { name: 'Side-lying open books, tight side', dose: '2 × 10' },
      { name: 'Single-arm wall slides', dose: '2 × 10 on the tight side' },
      { name: 'Sleeper stretch', dose: '30 s on the tight side' },
    ],
  },
  squatReps: {
    title: 'Leg endurance to build',
    why: 'Leg strength and endurance carry everything from stairs to sport.',
    fixes: [
      { name: 'Bodyweight squats', dose: '3 × 12, slow down' },
      { name: 'Wall sit', dose: '3 × 30 s' },
      { name: 'Step-ups', dose: '3 × 8 each leg' },
    ],
  },
  squatDepth: {
    title: 'Squat depth',
    why: 'A shallow squat usually comes from stiff ankles or hips rather than weak legs.',
    fixes: [
      { name: 'Ankle rocks (knee to wall)', dose: '2 × 10 each side' },
      { name: 'Deep squat hold', dose: '3 × 30 s' },
      { name: 'Goblet squat to a box', dose: '3 × 8' },
    ],
  },
  kneeTracking: {
    title: 'Knees cave in when squatting',
    why: 'Knees collapsing inward under load point to weak glutes and is a common source of knee pain.',
    fixes: [
      { name: 'Banded glute bridge', dose: '3 × 12' },
      { name: 'Lateral band walks', dose: '3 × 10 steps each way' },
      { name: 'Goblet squat, knees out', dose: '3 × 8' },
    ],
  },
  squatShift: {
    title: 'Shifting to one side when squatting',
    why: 'Shifting to one leg means the other is doing less, or a hip or ankle is stiffer on one side.',
    fixes: [
      { name: 'Reverse lunge', dose: '3 × 8 each leg' },
      { name: 'Cossack squat', dose: '2 × 6 each side' },
      { name: 'Squats facing a mirror', dose: '2 × 10, slow' },
    ],
  },
  balanceLeft: {
    title: 'Left-leg balance',
    why: 'Single-leg balance underpins walking, running and fall prevention.',
    fixes: [
      { name: 'Single-leg stand on the left, eyes open then closed', dose: '3 × 30 s' },
      { name: 'Step-ups, left leg', dose: '3 × 8' },
      { name: 'Calf raises on the left leg', dose: '3 × 12' },
    ],
  },
  balanceRight: {
    title: 'Right-leg balance',
    why: 'Single-leg balance underpins walking, running and fall prevention.',
    fixes: [
      { name: 'Single-leg stand on the right, eyes open then closed', dose: '3 × 30 s' },
      { name: 'Step-ups, right leg', dose: '3 × 8' },
      { name: 'Calf raises on the right leg', dose: '3 × 12' },
    ],
  },
  balanceSymmetry: {
    title: 'One leg balances worse',
    why: 'A big gap between sides is a common precursor to ankle and knee niggles.',
    fixes: [
      { name: 'Extra single-leg set on the weaker side', dose: '2 × 30 s daily' },
      { name: 'Reverse lunge, weaker leg first', dose: '3 × 8' },
    ],
  },
  toeTouch: {
    title: 'Tight hamstrings and lower back',
    why: 'Tight hamstrings limit your hip hinge, so the lower back takes more load when you lift.',
    fixes: [
      { name: 'Hamstring floss', dose: '2 × 10 each side' },
      { name: 'Inchworm', dose: '2 × 6' },
      { name: 'Romanian deadlift with a stick', dose: '3 × 10' },
    ],
  },
  plankHold: {
    title: 'Core endurance',
    why: 'Core endurance protects your back in every lift and long day at a desk.',
    fixes: [
      { name: 'Plank', dose: '3 × 20–30 s, add 5 s a week' },
      { name: 'Dead bug', dose: '3 × 8 each side' },
      { name: 'Bird dog', dose: '3 × 8 each side' },
    ],
  },
  plankLine: {
    title: 'Plank body line',
    why: 'Hips that sag or pike shift the work away from your core.',
    fixes: [
      { name: 'Plank with glutes squeezed and ribs down', dose: '3 × 20 s' },
      { name: 'Dead bug', dose: '3 × 8 each side' },
      { name: 'Glute bridge', dose: '3 × 12' },
    ],
  },
};

export type ScanProfile = { age?: number; heightCm?: number; weightKg?: number };

export type Finding = {
  metric: Metric;
  title: string;
  why: string;
  fixes: Fix[];
};

export type ScanReport = {
  createdAt: string;
  overall: number;
  level: { label: string; text: string };
  categories: { id: CategoryId; label: string; blurb: string; score: number | null }[];
  metrics: Metric[];
  strengths: Metric[];
  priorities: Finding[];
  summary: string;
  plan: { weeks: string; focus: string; items: string[] }[];
  program: string;
  completed: number;
  skipped: StepId[];
  unclear: StepId[];
  notes: string[];
};

const LEVELS = [
  { min: 85, label: 'Athletic', text: 'You move and hold positions like a trained athlete.' },
  {
    min: 70,
    label: 'Strong base',
    text: 'A solid foundation with a few specific things to sharpen.',
  },
  {
    min: 55,
    label: 'Building',
    text: 'A workable base with clear areas that will pay off quickly.',
  },
  { min: 0, label: 'Foundation', text: 'Start with the basics: the gains come fastest from here.' },
];

const PROGRAM_FOR: Record<CategoryId, string> = {
  posture: 'Personal training',
  mobility: 'Yoga & mobility',
  balance: 'Personal training',
  strength: 'Strength & power',
};

/** Combine step results into the scored report. */
export function buildReport(results: StepResult[], now = new Date()): ScanReport {
  const metrics = results.flatMap((r) => r.metrics);
  const left = metrics.find((m) => m.id === 'balanceLeft');
  const right = metrics.find((m) => m.id === 'balanceRight');
  if (left && right) {
    const gap = Math.abs(left.value - right.value);
    metrics.push(
      metric(
        'balanceSymmetry',
        'Balance symmetry',
        gap,
        's',
        gap < 4
          ? 'Even on both legs'
          : `${left.value < right.value ? 'Left' : 'Right'} leg is weaker`,
        lowerIsBetter(gap, 4, 15),
        'balance',
      ),
    );
  }
  const categories = (Object.keys(CATEGORY) as CategoryId[]).map((id) => {
    const scores = metrics.filter((m) => m.category === id).map((m) => m.score);
    return {
      id,
      ...CATEGORY[id],
      score: scores.length ? Math.round(scores.reduce((s, x) => s + x, 0) / scores.length) : null,
    };
  });
  const scored = categories.filter((c) => c.score !== null) as {
    id: CategoryId;
    label: string;
    blurb: string;
    score: number;
  }[];
  const overall = scored.length
    ? Math.round(scored.reduce((s, c) => s + c.score, 0) / scored.length)
    : 0;
  const level = LEVELS.find((l) => overall >= l.min)!;
  const strengths = metrics.filter((m) => m.score >= 85).sort((a, b) => b.score - a.score);
  const priorities = metrics
    .filter((m) => m.score < 70)
    .sort((a, b) => a.score - b.score)
    .slice(0, 4)
    .map((m) => ({ metric: m, ...ADVICE[m.id] }));
  const best = [...scored].sort((a, b) => b.score - a.score)[0];
  const worst = [...scored].sort((a, b) => a.score - b.score)[0];
  const summary = !scored.length
    ? 'Not enough of the check was clearly visible to score. Try again in brighter light with your whole body in view.'
    : [
        `You scored ${overall}/100: ${level.label.toLowerCase()}. ${level.text}`,
        best && best !== worst
          ? `Your strongest area is ${best.label.toLowerCase()} (${best.score}).`
          : '',
        priorities.length
          ? `Fix these first: ${priorities
              .slice(0, 3)
              .map((p) => p.title.toLowerCase())
              .join(', ')}.`
          : 'Nothing stood out as a weakness: keep training and re-test in a month.',
      ]
        .filter(Boolean)
        .join(' ');
  const firstFixes = priorities.slice(0, 3).map((p) => `${p.fixes[0].name} · ${p.fixes[0].dose}`);
  const secondFixes = priorities
    .slice(0, 3)
    .map((p) => p.fixes[1] && `${p.fixes[1].name} · ${p.fixes[1].dose}`)
    .filter(Boolean) as string[];
  const plan = [
    {
      weeks: 'Weeks 1–2',
      focus: 'Correct',
      items: [
        ...(firstFixes.length ? firstFixes : ['Full-body mobility flow · 10 min']),
        '3 short sessions a week, 15 minutes each',
      ],
    },
    {
      weeks: 'Weeks 3–4',
      focus: 'Build',
      items: [
        ...(secondFixes.length ? secondFixes : ['Squat, hinge, push, pull · 3 × 10']),
        'Add 2 strength sessions with a coach checking your form',
      ],
    },
    {
      weeks: 'Week 5',
      focus: 'Re-test',
      items: ['Run the Geez Fitness Check again and compare your scores'],
    },
  ];
  const notes = results.filter((r) => r.note).map((r) => `${stepById(r.id).title}: ${r.note}`);
  return {
    createdAt: now.toISOString(),
    overall,
    level: { label: level.label, text: level.text },
    categories,
    metrics,
    strengths,
    priorities,
    summary,
    plan,
    program: worst ? PROGRAM_FOR[worst.id] : 'Personal training',
    completed: results.filter((r) => r.status === 'done').length,
    skipped: results.filter((r) => r.status === 'skipped').map((r) => r.id),
    unclear: results.filter((r) => r.status === 'unclear').map((r) => r.id),
    notes,
  };
}

/** A short plain-text summary the visitor can send to the studio. */
export function reportMessage(report: ScanReport) {
  const lines = [
    `My Geez Fitness Check: ${report.overall}/100 (${report.level.label})`,
    ...report.categories.filter((c) => c.score !== null).map((c) => `• ${c.label}: ${c.score}`),
  ];
  if (report.priorities.length)
    lines.push(`To work on: ${report.priorities.map((p) => p.title).join(', ')}`);
  lines.push('I would like a coach to review it with me.');
  return lines.join('\n');
}

/** BMI context from optional inputs (Asia-Pacific cut-offs used by Indian guidelines). */
export function bodyContext(profile: ScanProfile) {
  const { heightCm, weightKg } = profile;
  if (!heightCm || !weightKg || heightCm < 120 || heightCm > 230 || weightKg < 30 || weightKg > 250)
    return null;
  const value = weightKg / (heightCm / 100) ** 2;
  const band =
    value < 18.5
      ? 'Below range'
      : value < 23
        ? 'Healthy range'
        : value < 25
          ? 'Above range'
          : 'Well above range';
  return { bmi: Math.round(value * 10) / 10, band };
}

/** The saved summary used to show progress on the next scan (kept on this device only). */
export type ScanSnapshot = {
  createdAt: string;
  overall: number;
  categories: Partial<Record<CategoryId, number>>;
};
export const snapshotOf = (report: ScanReport): ScanSnapshot => ({
  createdAt: report.createdAt,
  overall: report.overall,
  categories: Object.fromEntries(
    report.categories.filter((c) => c.score !== null).map((c) => [c.id, c.score as number]),
  ),
});
export function parseSnapshot(raw: string | null): ScanSnapshot | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as ScanSnapshot;
    if (typeof value?.overall !== 'number' || typeof value.createdAt !== 'string') return null;
    return value;
  } catch {
    return null;
  }
}
