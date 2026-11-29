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
  duckwalk: {
    seconds: 1.4,
    poses: [
      {
        head: [112, 60],
        neck: [108, 72],
        hip: [88, 104],
        kneeA: [116, 100],
        footA: [110, 126],
        kneeB: [100, 92],
        footB: [86, 126],
        elbowA: [122, 84],
        handA: [134, 84],
        elbowB: [118, 86],
        handB: [130, 88],
      },
      {
        head: [112, 56],
        neck: [108, 68],
        hip: [90, 100],
        kneeA: [110, 92],
        footA: [96, 126],
        kneeB: [114, 100],
        footB: [108, 126],
        elbowA: [122, 80],
        handA: [134, 82],
        elbowB: [118, 82],
        handB: [130, 84],
      },
    ],
  },
  bearcrawl: {
    seconds: 1.2,
    poses: [
      {
        head: [140, 72],
        neck: [126, 78],
        hip: [72, 76],
        kneeA: [92, 102],
        footA: [80, 126],
        kneeB: [80, 104],
        footB: [64, 126],
        elbowA: [134, 100],
        handA: [138, 126],
        elbowB: [124, 102],
        handB: [120, 126],
      },
      {
        head: [140, 72],
        neck: [126, 78],
        hip: [72, 76],
        kneeA: [80, 104],
        footA: [66, 126],
        kneeB: [92, 102],
        footB: [80, 126],
        elbowA: [124, 102],
        handA: [120, 126],
        elbowB: [134, 100],
        handB: [138, 126],
      },
    ],
  },
  crabwalk: {
    seconds: 1.3,
    poses: [
      {
        head: [56, 70],
        neck: [68, 80],
        hip: [116, 84],
        kneeA: [138, 72],
        footA: [146, 126],
        kneeB: [132, 74],
        footB: [132, 126],
        elbowA: [64, 102],
        handA: [60, 126],
        elbowB: [72, 102],
        handB: [74, 126],
      },
      {
        head: [56, 72],
        neck: [68, 82],
        hip: [116, 88],
        kneeA: [132, 74],
        footA: [132, 126],
        kneeB: [138, 72],
        footB: [146, 126],
        elbowA: [72, 102],
        handA: [74, 126],
        elbowB: [64, 102],
        handB: [60, 126],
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
};
