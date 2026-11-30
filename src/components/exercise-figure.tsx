'use client';
/**
 * A small stick figure for any library exercise, drawn with the landing page's figure engine
 * so plans, the movement library and practice share one visual language. Still by default;
 * it performs the movement while `animate` is true (hover or focus on its card).
 */
import { figurePoses, posePath, type Pose } from './landing/figures';
import s from './exercise-figure.module.css';

type P = [number, number];
const stand: Pose = {
  head: [100, 20],
  neck: [100, 34],
  hip: [99, 74],
  kneeA: [102, 100],
  footA: [101, 126],
  kneeB: [97, 100],
  footB: [96, 126],
  elbowA: [104, 54],
  handA: [106, 74],
  elbowB: [96, 54],
  handB: [94, 74],
};
const lift = (pose: Pose, dy: number): Pose =>
  Object.fromEntries(
    Object.entries(pose).map(([key, [x, y]]) => [key, [x, key.startsWith('foot') ? y : y - dy]]),
  ) as Pose;

const extra: Record<string, { poses: Pose[]; seconds: number }> = {
  curl: {
    seconds: 1.8,
    poses: [stand, { ...stand, handA: [112, 40], handB: [102, 42] }],
  },
  raise: {
    seconds: 2,
    poses: [
      stand,
      { ...stand, elbowA: [120, 40], handA: [138, 38], elbowB: [118, 42], handB: [136, 40] },
    ],
  },
  jack: {
    seconds: 1.2,
    poses: [
      stand,
      {
        ...stand,
        kneeA: [112, 100],
        footA: [120, 126],
        kneeB: [88, 100],
        footB: [80, 126],
        elbowA: [114, 22],
        handA: [122, 8],
        elbowB: [86, 22],
        handB: [78, 8],
      },
    ],
  },
  bridge: {
    seconds: 2.2,
    poses: [
      {
        head: [40, 118],
        neck: [52, 116],
        hip: [100, 118],
        kneeA: [124, 100],
        footA: [140, 126],
        kneeB: [122, 102],
        footB: [138, 126],
        elbowA: [70, 122],
        handA: [92, 124],
        elbowB: [70, 122],
        handB: [92, 124],
      },
      {
        head: [42, 118],
        neck: [54, 114],
        hip: [100, 96],
        kneeA: [126, 98],
        footA: [140, 126],
        kneeB: [124, 100],
        footB: [138, 126],
        elbowA: [70, 122],
        handA: [92, 124],
        elbowB: [70, 122],
        handB: [92, 124],
      },
    ],
  },
  crunch: {
    seconds: 1.8,
    poses: [
      {
        head: [44, 116],
        neck: [56, 114],
        hip: [100, 118],
        kneeA: [122, 100],
        footA: [140, 126],
        kneeB: [120, 102],
        footB: [138, 126],
        elbowA: [52, 104],
        handA: [46, 112],
        elbowB: [54, 104],
        handB: [48, 112],
      },
      {
        head: [62, 98],
        neck: [70, 106],
        hip: [100, 118],
        kneeA: [122, 100],
        footA: [140, 126],
        kneeB: [120, 102],
        footB: [138, 126],
        elbowA: [66, 90],
        handA: [60, 98],
        elbowB: [68, 90],
        handB: [62, 98],
      },
    ],
  },
  plank: {
    seconds: 2.4,
    poses: [figurePoses.pushup.poses[0], { ...figurePoses.pushup.poses[0], hip: [86, 102] as P }],
  },
  knees: {
    seconds: 0.9,
    poses: [
      { ...stand, kneeA: [118, 84], footA: [112, 106], elbowB: [92, 50], handB: [98, 40] },
      { ...stand, kneeB: [114, 84], footB: [108, 106], elbowA: [108, 50], handA: [102, 40] },
    ],
  },
  calf: { seconds: 1.4, poses: [stand, lift(stand, 6)] },
};

const all = { ...figurePoses, ...extra } as Record<string, { poses: Pose[]; seconds: number }>;

const BY_EXERCISE: Record<string, string> = {
  squat: 'squat',
  gobletsquat: 'squat',
  sumosquat: 'squat',
  pushup: 'pushup',
  inclinepushup: 'pushup',
  kneepushup: 'pushup',
  wallpushup: 'pushup',
  floorpress: 'pushup',
  curl: 'curl',
  hammercurl: 'curl',
  plank: 'plank',
  sideplank: 'plank',
  birddog: 'plank',
  deadbug: 'crunch',
  bearcrawl: 'plank',
  crabwalk: 'bridge',
  mountainclimber: 'plank',
  lunge: 'lunge',
  reverselunge: 'lunge',
  laterallunge: 'lunge',
  stepup: 'lunge',
  spidermanlunge: 'wgs',
  shoulderpress: 'press',
  tricepsextension: 'press',
  wallslides: 'press',
  lateralraise: 'raise',
  frontraise: 'raise',
  jumpingjack: 'jack',
  stepjack: 'jack',
  skipping: 'jack',
  glutebridge: 'bridge',
  crunch: 'crunch',
  row: 'deadlift',
  bandrow: 'deadlift',
  romaniandeadlift: 'deadlift',
  kettlebellswing: 'deadlift',
  hamstringstretch: 'deadlift',
  inchworm: 'deadlift',
  wallsit: 'squathold',
  deepsquathold: 'squathold',
  frogstretch: 'squathold',
  cossacksquat: 'squathold',
  anklerocks: 'squathold',
  duckwalk: 'squathold',
  highknees: 'knees',
  battleropes: 'knees',
  calfraise: 'calf',
  farmercarry: 'calf',
  catcow: 'catcow',
  childspose: 'catcow',
  worldsgreatest: 'wgs',
  thoracicrotation: 'wgs',
  hip9090: 'hipflexor',
};

const BY_GROUP: Record<string, string> = {
  'Upper body': 'press',
  'Lower body': 'squat',
  Core: 'plank',
  Conditioning: 'jack',
  Mobility: 'wgs',
  Strength: 'deadlift',
};

export function figureFor(exercise: string, group?: string) {
  return BY_EXERCISE[exercise] ?? (group ? BY_GROUP[group] : undefined) ?? 'squat';
}

export function ExerciseFigure({
  exercise,
  group,
  animate = false,
  className,
}: {
  exercise: string;
  group?: string;
  animate?: boolean;
  className?: string;
}) {
  const { poses, seconds } = all[figureFor(exercise, group)];
  const loop = [...poses, poses[0]];
  const figure = figureFor(exercise, group);
  // The working position reads best when still, except for holds that start in it.
  const still = poses[poses.length > 1 && !['squathold', 'wgs'].includes(figure) ? 1 : 0];
  const dur = `${seconds}s`;
  const splines = loop
    .slice(1)
    .map(() => '0.45 0 0.55 1')
    .join(';');
  return (
    <svg viewBox="0 0 200 140" className={`${s.figure} ${className ?? ''}`} aria-hidden="true">
      <path d="M24 127H176" className={s.floor} />
      <path d={posePath(still)} className={s.body}>
        {animate && (
          <animate
            attributeName="d"
            dur={dur}
            repeatCount="indefinite"
            calcMode="spline"
            keySplines={splines}
            values={loop.map(posePath).join(';')}
          />
        )}
      </path>
      <circle cx={still.head[0]} cy={still.head[1]} r="9" className={s.head}>
        {animate && (
          <>
            <animate
              attributeName="cx"
              dur={dur}
              repeatCount="indefinite"
              calcMode="spline"
              keySplines={splines}
              values={loop.map((pose) => pose.head[0]).join(';')}
            />
            <animate
              attributeName="cy"
              dur={dur}
              repeatCount="indefinite"
              calcMode="spline"
              keySplines={splines}
              values={loop.map((pose) => pose.head[1]).join(';')}
            />
          </>
        )}
      </circle>
    </svg>
  );
}
