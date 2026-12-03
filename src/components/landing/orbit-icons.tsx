/**
 * Animated line illustrations for the five hero goal circles. Every icon draws with
 * `currentColor` so the circle's style decides its colour, and every moving part has a
 * class from landing.module.css whose keyframes stop under reduced motion.
 */
import s from './landing.module.css';

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 5,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

export function Barbell() {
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

export function SkipRope() {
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

export function Flame() {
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

export function Flex() {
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

/** Move better: a standing side stretch that leans and returns. */
export function Stretch() {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <g className={s.artSway}>
        <circle cx="40" cy="22" r="8" fill="currentColor" />
        <path d="M48 66c0-14-2-24-8-32" {...stroke} strokeWidth={7} />
        <path d="M42 36c10-6 20-14 28-24" {...stroke} strokeWidth={5} />
        <path d="M45 44c8 2 14 6 18 12" {...stroke} strokeWidth={5} />
      </g>
      <path d="M48 66L34 90M48 66l16 24" {...stroke} strokeWidth={6} />
      <path d="M22 92h56" {...stroke} strokeWidth={3} className={s.artCut} opacity={0.5} />
    </svg>
  );
}
