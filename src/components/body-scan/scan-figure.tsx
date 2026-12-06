/**
 * Small animated demo of each Geez Body Scan test, in the landing page's stick-figure format
 * (200 × 140 view box, floor at y = 126). Front-view tests are drawn as the visitor sees
 * themselves in the mirrored camera, so "left leg" stands on the screen's left.
 */
import { posePath, type Pose } from '@/components/landing/figures';
import type { StepId } from '@/lib/body-check';
import f from './body-scan.module.css';

const stand: Pose = {
  head: [100, 30],
  neck: [100, 42],
  hip: [100, 80],
  kneeA: [106, 103],
  footA: [107, 126],
  kneeB: [94, 103],
  footB: [93, 126],
  elbowA: [111, 61],
  handA: [113, 80],
  elbowB: [89, 61],
  handB: [87, 80],
};
const armsUp: Pose = {
  ...stand,
  elbowA: [108, 24],
  handA: [107, 6],
  elbowB: [92, 24],
  handB: [93, 6],
};
const squat: Pose = {
  head: [100, 58],
  neck: [100, 70],
  hip: [100, 102],
  kneeA: [120, 104],
  footA: [110, 126],
  kneeB: [80, 104],
  footB: [90, 126],
  elbowA: [112, 84],
  handA: [108, 78],
  elbowB: [88, 84],
  handB: [92, 78],
};
const hands: Pick<Pose, 'elbowA' | 'handA' | 'elbowB' | 'handB'> = {
  elbowA: [117, 66],
  handA: [107, 80],
  elbowB: [83, 66],
  handB: [93, 80],
};
const onLeft: Pose = { ...stand, ...hands, kneeA: [112, 98], footA: [106, 110] };
const onRight: Pose = { ...stand, ...hands, kneeB: [88, 98], footB: [94, 110] };
const sideStand: Pose = {
  head: [102, 30],
  neck: [100, 42],
  hip: [99, 80],
  kneeA: [101, 103],
  footA: [100, 126],
  kneeB: [99, 103],
  footB: [98, 126],
  elbowA: [101, 62],
  handA: [102, 80],
  elbowB: [99, 62],
  handB: [100, 80],
};
const fold: Pose = {
  head: [128, 98],
  neck: [122, 86],
  hip: [100, 72],
  kneeA: [101, 99],
  footA: [100, 126],
  kneeB: [99, 99],
  footB: [98, 126],
  elbowA: [124, 104],
  handA: [120, 120],
  elbowB: [122, 104],
  handB: [118, 120],
};
const plank: Pose = {
  head: [44, 92],
  neck: [54, 98],
  hip: [112, 104],
  kneeA: [142, 110],
  footA: [172, 120],
  kneeB: [142, 110],
  footB: [172, 120],
  elbowA: [56, 122],
  handA: [74, 122],
  elbowB: [56, 122],
  handB: [74, 122],
};

const DEMO: Record<StepId, Pose[]> = {
  'posture-front': [stand, stand],
  'posture-side': [sideStand, sideStand],
  reach: [stand, armsUp],
  squat: [stand, squat],
  'balance-left': [{ ...stand, ...hands }, onLeft],
  'balance-right': [{ ...stand, ...hands }, onRight],
  fold: [sideStand, fold],
  plank: [plank, plank],
};

export function ScanFigure({ step, animate = true }: { step: StepId; animate?: boolean }) {
  const poses = DEMO[step];
  const loop = [...poses, poses[0]];
  const moving = animate && poses[0] !== poses[1];
  const splines = loop
    .slice(1)
    .map(() => '0.45 0 0.55 1')
    .join(';');
  return (
    <svg viewBox="0 0 200 140" className={f.figure} aria-hidden="true" key={step}>
      <path d="M14 127H186" className={f.figureFloor} />
      <path d={posePath(poses[0])} className={f.figureBody}>
        {moving && (
          <animate
            attributeName="d"
            dur="2.6s"
            repeatCount="indefinite"
            calcMode="spline"
            keySplines={splines}
            values={loop.map(posePath).join(';')}
          />
        )}
      </path>
      <circle cx={poses[0].head[0]} cy={poses[0].head[1]} r="8" className={f.figureHead}>
        {moving && (
          <>
            <animate
              attributeName="cx"
              dur="2.6s"
              repeatCount="indefinite"
              calcMode="spline"
              keySplines={splines}
              values={loop.map((p) => p.head[0]).join(';')}
            />
            <animate
              attributeName="cy"
              dur="2.6s"
              repeatCount="indefinite"
              calcMode="spline"
              keySplines={splines}
              values={loop.map((p) => p.head[1]).join(';')}
            />
          </>
        )}
      </circle>
    </svg>
  );
}
