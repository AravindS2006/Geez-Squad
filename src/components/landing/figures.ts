/**
 * Stick-figure poses for the landing page movement explorer. Each movement is a loop
 * of poses; the explorer morphs between them with SVG <animate>, which needs every
 * pose to produce a path with the same command sequence (see `posePath`).
 * Coordinates use a 200 × 140 view box with the floor at y = 126, figure facing right.
 */
import type { Movement } from '@/lib/landing-content';

type P = [number, number];
export type Pose = {
  head: P;
  neck: P;
  hip: P;
  kneeA: P;
  footA: P;
  kneeB: P;
  footB: P;
  elbowA: P;
  handA: P;
  elbowB: P;
  handB: P;
};

const pt = ([x, y]: P) => `${x} ${y}`;
/** One path: back leg, front leg, torso, back arm, front arm (fixed command order). */
export function posePath(p: Pose) {
  return [
    `M${pt(p.hip)}L${pt(p.kneeB)}L${pt(p.footB)}`,
    `M${pt(p.hip)}L${pt(p.kneeA)}L${pt(p.footA)}`,
    `M${pt(p.hip)}L${pt(p.neck)}`,
    `M${pt(p.neck)}L${pt(p.elbowB)}L${pt(p.handB)}`,
    `M${pt(p.neck)}L${pt(p.elbowA)}L${pt(p.handA)}`,
  ].join('');
}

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

export const figurePoses: Record<Movement['figure'], { poses: Pose[]; seconds: number }> = {
  squathold: {
    seconds: 3,
    poses: [
      {
        head: [110, 60],
        neck: [104, 72],
        hip: [86, 112],
        kneeA: [112, 96],
        footA: [104, 126],
        kneeB: [108, 98],
        footB: [98, 126],
        elbowA: [118, 82],
        handA: [134, 82],
        elbowB: [116, 84],
        handB: [132, 86],
      },
      {
        head: [104, 57],
        neck: [100, 70],
        hip: [86, 112],
        kneeA: [112, 96],
        footA: [104, 126],
        kneeB: [108, 98],
        footB: [98, 126],
        elbowA: [106, 52],
        handA: [110, 34],
        elbowB: [102, 52],
        handB: [105, 34],
      },
    ],
  },
  wgs: {
    seconds: 3,
    poses: [
      {
        head: [136, 70],
        neck: [124, 78],
        hip: [96, 100],
        kneeA: [126, 100],
        footA: [130, 126],
        kneeB: [70, 112],
        footB: [44, 124],
        elbowA: [126, 100],
        handA: [126, 124],
        elbowB: [128, 100],
        handB: [129, 124],
      },
      {
        head: [124, 58],
        neck: [118, 72],
        hip: [96, 100],
        kneeA: [126, 100],
        footA: [130, 126],
        kneeB: [70, 112],
        footB: [44, 124],
        elbowA: [124, 98],
        handA: [126, 124],
        elbowB: [116, 50],
        handB: [114, 28],
      },
    ],
  },
  hipflexor: {
    seconds: 2.8,
    poses: [
      {
        head: [98, 44],
        neck: [98, 58],
        hip: [98, 96],
        kneeA: [124, 96],
        footA: [124, 126],
        kneeB: [80, 124],
        footB: [56, 124],
        elbowA: [101, 76],
        handA: [103, 94],
        elbowB: [96, 76],
        handB: [95, 94],
      },
      {
        head: [104, 46],
        neck: [104, 60],
        hip: [106, 100],
        kneeA: [130, 98],
        footA: [124, 126],
        kneeB: [84, 124],
        footB: [58, 124],
        elbowA: [106, 36],
        handA: [107, 16],
        elbowB: [102, 36],
        handB: [102, 16],
      },
    ],
  },
  catcow: {
    seconds: 2.6,
    poses: [
      {
        head: [140, 72],
        neck: [128, 84],
        hip: [76, 90],
        kneeA: [80, 126],
        footA: [50, 126],
        kneeB: [78, 126],
        footB: [48, 126],
        elbowA: [128, 106],
        handA: [128, 126],
        elbowB: [126, 106],
        handB: [126, 126],
      },
      {
        head: [134, 100],
        neck: [126, 80],
        hip: [78, 82],
        kneeA: [80, 126],
        footA: [50, 126],
        kneeB: [78, 126],
        footB: [48, 126],
        elbowA: [128, 104],
        handA: [128, 126],
        elbowB: [126, 104],
        handB: [126, 126],
      },
    ],
  },
  squat: {
    seconds: 2.2,
    poses: [
      stand,
      {
        head: [112, 54],
        neck: [108, 66],
        hip: [82, 96],
        kneeA: [112, 96],
        footA: [101, 126],
        kneeB: [108, 96],
        footB: [96, 126],
        elbowA: [124, 70],
        handA: [142, 70],
        elbowB: [122, 72],
        handB: [140, 72],
      },
    ],
  },
  lunge: {
    seconds: 2.2,
    poses: [
      stand,
      {
        head: [104, 40],
        neck: [104, 54],
        hip: [102, 92],
        kneeA: [126, 94],
        footA: [126, 126],
        kneeB: [86, 120],
        footB: [62, 124],
        elbowA: [108, 74],
        handA: [110, 92],
        elbowB: [100, 74],
        handB: [98, 92],
      },
    ],
  },
  deadlift: {
    seconds: 2.4,
    poses: [
      stand,
      {
        head: [146, 66],
        neck: [134, 68],
        hip: [88, 76],
        kneeA: [100, 100],
        footA: [101, 126],
        kneeB: [96, 100],
        footB: [96, 126],
        elbowA: [134, 86],
        handA: [132, 104],
        elbowB: [130, 86],
        handB: [128, 104],
      },
    ],
  },
  pushup: {
    seconds: 1.8,
    poses: [
      {
        head: [146, 74],
        neck: [134, 80],
        hip: [86, 98],
        kneeA: [64, 108],
        footA: [42, 120],
        kneeB: [64, 108],
        footB: [42, 120],
        elbowA: [134, 102],
        handA: [134, 126],
        elbowB: [132, 102],
        handB: [132, 126],
      },
      {
        head: [146, 98],
        neck: [134, 104],
        hip: [86, 112],
        kneeA: [64, 116],
        footA: [42, 120],
        kneeB: [64, 116],
        footB: [42, 120],
        elbowA: [118, 110],
        handA: [134, 126],
        elbowB: [116, 110],
        handB: [132, 126],
      },
    ],
  },
  press: {
    seconds: 2.2,
    poses: [
      {
        ...stand,
        elbowA: [110, 46],
        handA: [107, 31],
        elbowB: [90, 46],
        handB: [93, 31],
      },
      {
        ...stand,
        elbowA: [106, 18],
        handA: [104, 4],
        elbowB: [94, 18],
        handB: [96, 4],
      },
    ],
  },
};
