/**
 * Animated line illustrations for the five hero circles. Every icon draws with
 * `currentColor` so the circle's style decides its colour, and every moving part has a
 * class from landing.module.css whose keyframes stop under reduced motion.
 */
import s from './landing.module.css';

export type OrbitSet = 'gear' | 'fuel' | 'mood';
export type OrbitIcon = {
  id: string;
  label: string;
  caption: string;
  Art: () => React.JSX.Element;
};

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

function Dumbbell() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artLift}>
        <rect x="16" y="38" width="10" height="26" rx="4" fill="currentColor" />
        <rect x="27" y="43" width="7" height="16" rx="3" fill="currentColor" />
        <rect x="34" y="48.5" width="32" height="5" rx="2.5" fill="currentColor" />
        <rect x="66" y="43" width="7" height="16" rx="3" fill="currentColor" />
        <rect x="74" y="38" width="10" height="26" rx="4" fill="currentColor" />
      </g>
      <g className={s.artSparks} {...stroke} strokeWidth={3.5}>
        <path d="M30 24l-4-6M50 20v-7M70 24l4-6" />
      </g>
      <path d="M24 84h52" {...stroke} strokeWidth={3} opacity={0.45} />
    </svg>
  );
}

function Kettlebell() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artSwing}>
        <path d="M50 8v16" {...stroke} strokeWidth={3} strokeDasharray="2 5" />
        <path d="M38 40c0-12 24-12 24 0" {...stroke} strokeWidth={6} />
        <path
          d="M30 62c0-14 9-22 20-22s20 8 20 22c0 8-4 14-8 17H38c-4-3-8-9-8-17z"
          fill="currentColor"
        />
        <text
          x="50"
          y="68"
          textAnchor="middle"
          className={s.artBellText}
          fontSize="13"
          fontWeight="800"
        >
          16
        </text>
      </g>
    </svg>
  );
}

function SkipRope() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artRope}>
        <ellipse cx="50" cy="52" rx="34" ry="36" {...stroke} strokeWidth={3.5} />
      </g>
      <g className={s.artJump}>
        <circle cx="50" cy="26" r="7" fill="currentColor" />
        <path d="M50 34v24M50 58l-8 16M50 58l8 16M50 40l-14 10M50 40l14 10" {...stroke} />
      </g>
      <path d="M26 90h48" {...stroke} strokeWidth={3} opacity={0.45} />
    </svg>
  );
}

function DuckWalk() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artBob}>
        <circle cx="56" cy="34" r="7" fill="currentColor" />
        <path d="M54 42l-6 20M48 62l16 2M64 64l-4 14M48 62l-14 4M34 66l2 12" {...stroke} />
        <path d="M52 48l14 6" {...stroke} />
      </g>
      <g className={s.artGround} {...stroke} strokeWidth={3} opacity={0.5}>
        <path d="M8 86h10M28 86h10M48 86h10M68 86h10M88 86h10" />
      </g>
    </svg>
  );
}

function BattleRopes() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artWave} {...stroke} strokeWidth={4.5}>
        <path d="M-40 40q10-14 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0" />
        <path d="M-40 62q10 14 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0" />
      </g>
      <circle cx="84" cy="51" r="6" fill="currentColor" />
    </svg>
  );
}

function SaladBowl() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artSteam} {...stroke} strokeWidth={3.5}>
        <path d="M36 30c-4-6 4-8 0-14" />
        <path d="M50 28c-4-6 4-8 0-14" />
        <path d="M64 30c-4-6 4-8 0-14" />
      </g>
      <g className={s.artLeaves}>
        <circle cx="38" cy="50" r="8" fill="currentColor" opacity={0.55} />
        <circle cx="52" cy="46" r="9" fill="currentColor" opacity={0.75} />
        <circle cx="64" cy="51" r="7" fill="currentColor" opacity={0.55} />
      </g>
      <path d="M20 54h60c0 16-13 28-30 28S20 70 20 54z" fill="currentColor" />
    </svg>
  );
}

function Coconut() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artWobble}>
        <path d="M62 14l-8 30" {...stroke} strokeWidth={4} />
        <circle className={s.artSip} cx="58" cy="30" r="2.5" fill="currentColor" />
        <circle cx="50" cy="60" r="26" fill="currentColor" />
        <path d="M36 50c6-6 22-6 28 0" {...stroke} strokeWidth={3} className={s.artCut} />
      </g>
    </svg>
  );
}

function WaterBottle() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id="gz-bottle-clip">
          <path d="M38 30h24v6c4 3 6 7 6 12v34c0 4-3 7-7 7H39c-4 0-7-3-7-7V48c0-5 2-9 6-12z" />
        </clipPath>
      </defs>
      <rect x="40" y="16" width="20" height="10" rx="3" fill="currentColor" />
      <g clipPath="url(#gz-bottle-clip)">
        <g className={s.artFill}>
          <path
            className={s.artWaterWave}
            d="M0 60q8-5 16 0t16 0 16 0 16 0 16 0 16 0 16 0V100H0z"
            fill="currentColor"
          />
        </g>
      </g>
      <path
        d="M38 30h24v6c4 3 6 7 6 12v34c0 4-3 7-7 7H39c-4 0-7-3-7-7V48c0-5 2-9 6-12z"
        {...stroke}
        strokeWidth={4}
      />
    </svg>
  );
}

function Shaker() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artShake}>
        <rect x="34" y="16" width="32" height="12" rx="4" fill="currentColor" />
        <path d="M34 32h32l-4 52H38z" {...stroke} strokeWidth={4.5} />
        <path d="M38 56h24" {...stroke} strokeWidth={3} />
        <g className={s.artBubbles}>
          <circle cx="44" cy="70" r="3" fill="currentColor" />
          <circle cx="54" cy="64" r="2.5" fill="currentColor" />
          <circle cx="50" cy="76" r="2" fill="currentColor" />
        </g>
      </g>
    </svg>
  );
}

function AppleArt() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artLeaf}>
        <path d="M52 26c2-10 10-14 18-12-2 9-9 13-18 12z" fill="currentColor" />
      </g>
      <path d="M50 28v-8" {...stroke} strokeWidth={4} />
      <path
        d="M50 34c-6-4-24-6-26 14-2 18 10 34 18 34 4 0 6-2 8-2s4 2 8 2c8 0 20-16 18-34-2-20-20-18-26-14z"
        fill="currentColor"
      />
      <g className={s.artTwinkle} {...stroke} strokeWidth={3}>
        <path d="M80 30v8M76 34h8" />
      </g>
    </svg>
  );
}

function Flame() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artFlicker}>
        <path
          d="M50 12c4 14 22 22 22 42 0 14-10 26-22 26S28 68 28 54c0-10 6-16 10-22 0 8 4 12 8 12-2-12 2-22 4-32z"
          fill="currentColor"
        />
      </g>
      <g className={s.artFace}>
        <circle cx="43" cy="58" r="3" className={s.artCutFill} />
        <circle cx="57" cy="58" r="3" className={s.artCutFill} />
        <path d="M43 67q7 5 14 0" {...stroke} strokeWidth={3} className={s.artCut} />
      </g>
    </svg>
  );
}

function Flex() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artPulse}>
        <path
          d="M20 74c6-18 14-30 22-38l-4-12c4-4 12-4 16 2l2 12c10-6 24-2 26 10 2 14-10 26-26 26z"
          fill="currentColor"
        />
      </g>
      <g className={s.artSparks} {...stroke} strokeWidth={3.5}>
        <path d="M78 22l6-6M84 34h8M70 14v-6" />
      </g>
    </svg>
  );
}

function Smile() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artHop}>
        <circle cx="50" cy="52" r="30" fill="currentColor" />
        <g className={s.artBlink}>
          <circle cx="40" cy="46" r="4" className={s.artCutFill} />
          <circle cx="60" cy="46" r="4" className={s.artCutFill} />
        </g>
        <path d="M36 58q14 14 28 0" {...stroke} strokeWidth={4} className={s.artCut} />
      </g>
      <g className={s.artTwinkle} {...stroke} strokeWidth={3}>
        <path d="M84 20v8M80 24h8M16 30v6M13 33h6" />
      </g>
    </svg>
  );
}

function Sweat() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle cx="48" cy="54" r="28" fill="currentColor" />
      <path d="M36 50h8M52 50h8" {...stroke} strokeWidth={4} className={s.artCut} />
      <path d="M38 66q10-6 20 0" {...stroke} strokeWidth={4} className={s.artCut} />
      <path
        className={s.artDrop}
        d="M78 26c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12z"
        fill="currentColor"
      />
    </svg>
  );
}

function Trophy() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artRise}>
        <path d="M32 20h36v16c0 12-8 20-18 20s-18-8-18-20z" fill="currentColor" />
        <path d="M32 26H22c0 10 4 16 12 16M68 26h10c0 10-4 16-12 16" {...stroke} strokeWidth={4} />
        <path d="M50 56v12M36 80h28M40 70h20v10H40z" {...stroke} strokeWidth={4.5} />
      </g>
      <path className={s.artStar} d="M50 26l3 6 6 1-4.5 4 1 6-5.5-3-5.5 3 1-6-4.5-4 6-1z" />
    </svg>
  );
}

export const orbitSets: Record<OrbitSet, { label: string; icons: OrbitIcon[] }> = {
  gear: {
    label: 'Gear',
    icons: [
      { id: 'lift', label: 'Lift', caption: 'Dumbbell strength', Art: Dumbbell },
      { id: 'swing', label: 'Swing', caption: 'Kettlebell power', Art: Kettlebell },
      { id: 'duck', label: 'Duck walk', caption: 'The Geez classic', Art: DuckWalk },
      { id: 'skip', label: 'Skip', caption: 'Rope cardio', Art: SkipRope },
      { id: 'ropes', label: 'Ropes', caption: 'Battle-rope burn', Art: BattleRopes },
    ],
  },
  fuel: {
    label: 'Fuel',
    icons: [
      { id: 'bowl', label: 'Eat clean', caption: 'Warm, wholesome meals', Art: SaladBowl },
      { id: 'coconut', label: 'Tender coconut', caption: 'Chennai’s best recovery', Art: Coconut },
      { id: 'water', label: 'Hydrate', caption: 'Three litres a day', Art: WaterBottle },
      { id: 'shake', label: 'Protein', caption: 'Recover and rebuild', Art: Shaker },
      { id: 'apple', label: 'Fresh fruit', caption: 'Real food first', Art: AppleArt },
    ],
  },
  mood: {
    label: 'Mood',
    icons: [
      { id: 'fire', label: 'Fired up', caption: 'Pre-workout energy', Art: Flame },
      { id: 'strong', label: 'Strong', caption: 'Feel the progress', Art: Flex },
      { id: 'happy', label: 'Happy', caption: 'Endorphins on', Art: Smile },
      { id: 'sweat', label: 'Sweaty', caption: 'Earned every drop', Art: Sweat },
      { id: 'champ', label: 'Champion', caption: 'New personal best', Art: Trophy },
    ],
  },
};

export const ORBIT_SET_ORDER: OrbitSet[] = ['gear', 'fuel', 'mood'];
