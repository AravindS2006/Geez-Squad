/**
 * Animated line illustrations for the five hero circles. Every icon draws with
 * `currentColor` so the circle's style decides its colour, and every moving part has a
 * class from landing.module.css whose keyframes stop under reduced motion.
 */
import { useId } from 'react';
import s from './landing.module.css';

export type OrbitSet = 'fuel' | 'gear' | 'mood';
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
        <rect x="14" y="36" width="11" height="28" rx="4" fill="currentColor" />
        <rect x="26" y="41" width="8" height="18" rx="3" fill="currentColor" />
        <rect x="34" y="47.5" width="32" height="5" rx="2.5" fill="currentColor" />
        <rect x="66" y="41" width="8" height="18" rx="3" fill="currentColor" />
        <rect x="75" y="36" width="11" height="28" rx="4" fill="currentColor" />
      </g>
      <g className={s.artSparks} {...stroke} strokeWidth={3.5}>
        <path d="M30 22l-4-6M50 18v-8M70 22l4-6" />
      </g>
      <path className={s.artShadow} d="M30 86h40" {...stroke} strokeWidth={4} opacity={0.35} />
    </svg>
  );
}

function Kettlebell() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artTrail} {...stroke} strokeWidth={2.5} opacity={0.4}>
        <path d="M18 66q32 26 64 0" strokeDasharray="3 7" />
      </g>
      <g className={s.artSwing}>
        <path d="M50 6v16" {...stroke} strokeWidth={3} strokeDasharray="2 5" />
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

function Barbell() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artPress}>
        <rect x="6" y="47" width="88" height="5" rx="2.5" fill="currentColor" />
        <g className={s.artPlatesL}>
          <rect x="12" y="30" width="9" height="39" rx="3" fill="currentColor" />
          <rect x="22" y="36" width="6" height="27" rx="2" fill="currentColor" />
        </g>
        <g className={s.artPlatesR}>
          <rect x="72" y="36" width="6" height="27" rx="2" fill="currentColor" />
          <rect x="79" y="30" width="9" height="39" rx="3" fill="currentColor" />
        </g>
      </g>
      <g className={s.artSparks} {...stroke} strokeWidth={3}>
        <path d="M40 84h20M44 92h12" />
      </g>
    </svg>
  );
}

function SkipRope() {
  // The rope is a loop from hand to hand. Flipping it about the hands' height reads as the
  // rope turning: under the feet, flat at the hands, then over the head. The jumper is in
  // the air each time the rope passes under the feet.
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <path className={s.artSkipShadow} d="M38 92h24" {...stroke} strokeWidth={3} opacity={0.4} />
      <g className={s.artSkipper}>
        <g className={s.artSkipRope}>
          <path d="M30 50C30 102 70 102 70 50" {...stroke} strokeWidth={2.5} />
        </g>
        <circle cx="50" cy="22" r="7" fill="currentColor" />
        <path
          d="M50 30v24M50 36l-14 12M50 36l14 12M50 54l-7 18M50 54l7 18"
          {...stroke}
          strokeWidth={4.5}
        />
        <rect x="27" y="45" width="6" height="10" rx="2.5" fill="currentColor" />
        <rect x="67" y="45" width="6" height="10" rx="2.5" fill="currentColor" />
      </g>
    </svg>
  );
}

function BattleRopes() {
  // Two ropes run from the hands to an anchor. Waves travel from the hands to the anchor
  // inside a clip window (the lower rope a quarter wave behind), so both ends stay fixed
  // while the hands pump and the ropes never cross.
  const clip = useId();
  const wave = 'M-20 0q10-11 20 0t20 0 20 0 20 0 20 0 20 0 20 0 20 0';
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <rect x="30" y="20" width="54" height="60" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`} {...stroke} strokeWidth={3.5}>
        <g transform="translate(0 42)">
          <path className={s.artRopeWave} d={wave} />
        </g>
        <g transform="translate(-10 62)">
          <path className={s.artRopeWave} d={wave} />
        </g>
      </g>
      <rect x="82" y="36" width="8" height="32" rx="3" fill="currentColor" />
      <g className={s.artRopeArms}>
        <circle cx="14" cy="34" r="6.5" fill="currentColor" />
        <path d="M15 41l6 16M21 57l-8 17M21 57l9 17" {...stroke} strokeWidth={4.5} />
        <path d="M16 45l14-3M16 47l14 15" {...stroke} strokeWidth={3.5} />
      </g>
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
  // A tender coconut as the street vendors serve it: the top shaved to a cone and sliced
  // open to the white flesh, a straw in, and sips running up the straw.
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artWobble}>
        <path
          d="M37 33C29 43 22 52 23 65c1 15 13 24 27 24s26-9 27-24c1-13-6-22-14-32z"
          fill="currentColor"
        />
        <g className={s.artCut} {...stroke} strokeWidth={2.5} opacity={0.55}>
          <path d="M39 37l-7 13M61 37l7 13" />
          <path d="M31 67c1 7 5 12 11 15" strokeWidth={3} />
        </g>
        <ellipse cx="50" cy="33" rx="13" ry="4.5" fill="currentColor" />
        <ellipse cx="50" cy="33" rx="10" ry="3" className={s.artCutFill} />
        <ellipse cx="53" cy="33" rx="3.4" ry="1.4" fill="currentColor" />
        <path d="M53 33l5-23q1-4 5-4h9" {...stroke} strokeWidth={4.5} />
        <g className={s.artStraw}>
          <circle cx="54" cy="29" r="1.3" className={s.artCutFill} />
          <circle cx="54" cy="29" r="1.3" className={s.artCutFill} />
        </g>
      </g>
    </svg>
  );
}

const BOTTLE = 'M38 30h24v6c4 3 6 7 6 12v34c0 4-3 7-7 7H39c-4 0-7-3-7-7V48c0-5 2-9 6-12z';
// One wave period is 32 units. The water is drawn over five periods and slides exactly one
// period per loop, so the loop is seamless and the bottle is always full width.
const WAVE = 'M-32 0q8-5 16 0t16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0 16 0V64H-32z';

function WaterBottle() {
  const clip = useId();
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <path d={BOTTLE} />
        </clipPath>
      </defs>
      <rect x="40" y="15" width="20" height="10" rx="3" fill="currentColor" />
      <rect x="43" y="25" width="14" height="4" rx="1" fill="currentColor" opacity={0.55} />
      <g clipPath={`url(#${clip})`}>
        <g className={s.artFill}>
          <g transform="translate(0 56)">
            <path className={s.artWaveBack} d={WAVE} fill="currentColor" opacity={0.35} />
            <g transform="translate(0 3)">
              <path className={s.artWaveFront} d={WAVE} fill="currentColor" />
            </g>
          </g>
          <g className={s.artBubbles}>
            <circle cx="44" cy="84" r="2.2" className={s.artCutFill} />
            <circle cx="55" cy="80" r="1.8" className={s.artCutFill} />
            <circle cx="50" cy="86" r="1.5" className={s.artCutFill} />
          </g>
        </g>
      </g>
      <path d={BOTTLE} {...stroke} strokeWidth={4} />
      <path d="M38.5 50v24" {...stroke} strokeWidth={2.5} className={s.artCut} opacity={0.6} />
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
  // The flexed-arm (💪) pose: a sleeved upper arm from the left, a clear notch at the inner
  // elbow, the forearm up and a fist on top. The arm curls from the shoulder while the bicep
  // circle (hidden inside the outline at rest) swells past the peak on each flex.
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artFlex}>
        <circle className={s.artBicep} cx="38" cy="48" r="13" fill="currentColor" />
        <path
          d="M17 50C22 42 29 35 38 34C47 33 55 41 58 57C60 49 62 41 65 35C60 32 57 27 57 21C57 14 62 9 69 9C77 9 84 13 85 20C86 27 84 32 80 36C85 44 87 55 85 66C84 76 79 82 70 86C56 91 34 91 17 88Z"
          fill="currentColor"
        />
        <path d="M4 52c0-3 2-5 5-5h10v44H9c-3 0-5-2-5-5z" fill="currentColor" />
        <g className={s.artCut} {...stroke} strokeWidth={2.5}>
          <path d="M63 18q9-4 19 0M62 25q9-4 20 0M27 46q4-7 12-9" opacity={0.6} />
          {/* T-shirt sleeve hem. */}
          <path d="M19 49v40" strokeWidth={3} />
        </g>
      </g>
      <g className={s.artSparks} {...stroke} strokeWidth={3.5}>
        <path d="M17 31l-6-5M27 24l-2-8M39 23l3-8" />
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
  fuel: {
    label: 'Fuel',
    icons: [
      { id: 'bowl', label: 'Eat clean', caption: 'Warm, wholesome meals', Art: SaladBowl },
      { id: 'coconut', label: 'Coconut', caption: 'Chennai’s best recovery', Art: Coconut },
      { id: 'water', label: 'Hydrate', caption: 'Three litres a day', Art: WaterBottle },
      { id: 'shake', label: 'Protein', caption: 'Recover and rebuild', Art: Shaker },
      { id: 'apple', label: 'Fresh fruit', caption: 'Real food first', Art: AppleArt },
    ],
  },
  gear: {
    label: 'Gear',
    icons: [
      { id: 'lift', label: 'Lift', caption: 'Dumbbell strength', Art: Dumbbell },
      { id: 'swing', label: 'Swing', caption: 'Kettlebell power', Art: Kettlebell },
      { id: 'press', label: 'Press', caption: 'Barbell strength', Art: Barbell },
      { id: 'skip', label: 'Skip', caption: 'Rope cardio', Art: SkipRope },
      { id: 'ropes', label: 'Ropes', caption: 'Battle-rope burn', Art: BattleRopes },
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

/** Fuel leads; the hero moves on to Gear and Mood and keeps cycling. */
export const ORBIT_SET_ORDER: OrbitSet[] = ['fuel', 'gear', 'mood'];
