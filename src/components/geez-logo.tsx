/**
 * The Geez Squad logo: five glossy emoji faces above the GEEZ SQUAD stencil wordmark, all in
 * CSS and inline SVG so it stays sharp at any size. The faces run the "geez" range of moods:
 * side-eye with a raised palm, angry, pleading, sad with a tear, and a smug thumbs-up. Each one
 * acts out its mood on a loop (darting eyes, a wave, a scowl, glistening eyes, a falling tear,
 * a thumb pump) and blinks. `animated` adds a bobbing wave, a pop that runs along the row and a
 * hop on hover. `tone` only sets the wordmark colour: `light` for dark backgrounds, `ink` for
 * light surfaces. Reduced motion shows the faces still.
 */
import s from './geez-logo.module.css';
import { WORDMARK_PATH, WORDMARK_VIEWBOX } from './geez-wordmark-path';

function Eye({
  x,
  y,
  rx = 6.6,
  ry = 7.6,
  iris = 4.4,
  look = [0, 0],
  className = '',
}: {
  x: number;
  y: number;
  rx?: number;
  ry?: number;
  iris?: number;
  look?: [number, number];
  className?: string;
}) {
  const ix = x + look[0];
  const iy = y + look[1];
  return (
    <g className={`${s.eye} ${className}`}>
      <ellipse cx={x} cy={y} rx={rx} ry={ry} className={s.white} />
      <g className={s.look}>
        <circle cx={ix} cy={iy} r={iris} className={s.iris} />
        <circle cx={ix} cy={iy} r={iris * 0.5} className={s.pupil} />
        <circle
          cx={ix - iris * 0.38}
          cy={iy - iris * 0.42}
          r={iris * 0.3}
          className={`${s.glint} ${s.shine}`}
        />
        <circle cx={ix + iris * 0.42} cy={iy + iris * 0.38} r={iris * 0.14} className={s.glint} />
      </g>
    </g>
  );
}

/** Side-eye with a "hold on" palm. */
const Hmm = () => (
  <>
    <path d="M13 18.5Q20 13.2 27.5 16.5M36.5 19.2Q43 17 50.5 19.6" className={s.brow} />
    <Eye x={21} y={28} look={[2.2, 0.4]} />
    <Eye x={43} y={28} look={[2.2, 0.4]} />
    <path d="M25 45.6 39.5 44.4" className={s.mouth} />
    <g transform="translate(55.5 66.5) rotate(-8) scale(0.8)">
      <g className={s.wave}>
        <rect
          x={-12.4}
          y={-14.5}
          width={3.8}
          height={9.5}
          rx={1.9}
          className={s.skin}
          transform="rotate(-32 -10.5 -6)"
        />
        <rect x={-6.4} y={-21} width={3.6} height={12} rx={1.8} className={s.skin} />
        <rect x={-2.6} y={-23.6} width={3.6} height={14} rx={1.8} className={s.skin} />
        <rect x={1.2} y={-22.6} width={3.6} height={13} rx={1.8} className={s.skin} />
        <rect x={4.8} y={-19.2} width={3.4} height={10} rx={1.7} className={s.skin} />
        <rect x={-7.2} y={-12.4} width={15.4} height={13.4} rx={5} className={s.skin} />
      </g>
    </g>
  </>
);

/** Scowling, with a hot flush (the flush is the face's ::before). */
const Angry = () => (
  <>
    <Eye x={21} y={31.5} ry={6.2} iris={4.1} look={[0.8, 0.6]} />
    <Eye x={43} y={31.5} ry={6.2} iris={4.1} look={[-0.8, 0.6]} />
    <g className={s.scowl}>
      <path d="M11.5 19.5 28 26.2M52.5 19.5 36 26.2" className={`${s.brow} ${s.thick}`} />
    </g>
    <path d="M23 48.5Q32 40.5 41 48.5" className={s.mouth} />
  </>
);

/** Big glistening eyes and clasped hands. */
const Pleading = () => (
  <>
    <path d="M13.5 18.5Q19 12.8 27 12.6M50.5 18.5Q45 12.8 37 12.6" className={s.brow} />
    <Eye x={21} y={29.5} rx={8} ry={9} iris={6.3} look={[0, 1]} className={s.teary} />
    <Eye x={43} y={29.5} rx={8} ry={9} iris={6.3} look={[0, 1]} className={s.teary} />
    <path d="M28 45.4Q32 42.6 36 45.4" className={s.mouth} />
    <g transform="translate(32 67.5) scale(0.78)">
      <g className={s.rub}>
        <rect x={-10.5} y={-15} width={21} height={15.5} rx={6.5} className={s.skin} />
        <path d="M-6 -13.6V-4M-2 -14.6V-4M2 -14.6V-4M6 -13.6V-4" className={s.crease} />
        <rect x={-3.8} y={-20} width={3.6} height={8.5} rx={1.8} className={s.skin} />
        <rect x={0.2} y={-20} width={3.6} height={8.5} rx={1.8} className={s.skin} />
      </g>
    </g>
  </>
);

/** Downcast eyes and a tear that keeps falling. */
const Sad = () => (
  <>
    <path d="M13.5 20Q20 15.6 27 16.4M50.5 20Q44 15.6 37 16.4" className={s.brow} />
    <Eye x={21} y={30.5} ry={7} look={[0, 2.2]} className={s.slow} />
    <Eye x={43} y={30.5} ry={7} look={[0, 2.2]} className={s.slow} />
    <path d="M24 49Q32 42.4 40 49" className={s.mouth} />
    <g transform="translate(45.5 36)">
      <g className={s.tear}>
        <path d="M0 0C-2.6 3.8-3.7 5.8-3.7 7.6a3.7 3.7 0 0 0 7.4 0C3.7 5.8 2.6 3.8 0 0Z" />
        <ellipse cx={-1.3} cy={7} rx={0.9} ry={1.5} className={s.glint} />
      </g>
    </g>
  </>
);

/** Raised brows, a smirk, a wink and a thumbs-up. */
const ThumbsUp = () => (
  <>
    <path d="M14 18Q20.5 12.6 27.5 16M36.5 16Q43.5 12.6 50 18" className={s.brow} />
    <Eye x={21} y={28} look={[0.6, 0.4]} />
    <Eye x={43} y={28} look={[0.6, 0.4]} className={s.wink} />
    <path d="M22 41.5Q31 50.5 42.5 40" className={s.mouth} />
    <g transform="translate(54.5 65.5) scale(0.86)">
      <g className={s.thumb}>
        <rect
          x={-4.6}
          y={-25}
          width={5.2}
          height={13.5}
          rx={2.6}
          className={s.skin}
          transform="rotate(-8 -2 -12)"
        />
        <rect x={-8.4} y={-14.5} width={14.4} height={14.6} rx={4.6} className={s.skin} />
        <path d="M-8 -10.2H-1.5M-8 -6.2H-1.5M-8 -2.4H-1.5" className={s.crease} />
      </g>
    </g>
  </>
);

const FACES = [
  { label: 'side-eye', mood: s.hmm, Art: Hmm },
  { label: 'angry', mood: s.angry, Art: Angry },
  { label: 'pleading', mood: s.pleading, Art: Pleading },
  { label: 'sad', mood: s.sad, Art: Sad },
  { label: 'thumbs up', mood: s.thumbsUp, Art: ThumbsUp },
];

export function GeezLogo({
  tone = 'light',
  size = 'md',
  wordmark = true,
  layout = 'stacked',
  animated = false,
  label = 'Geez Squad',
}: {
  tone?: 'light' | 'ink';
  size?: 'xs' | 'sm' | 'nav' | 'md' | 'lg';
  wordmark?: boolean;
  layout?: 'stacked' | 'inline';
  animated?: boolean;
  /** Accessible name; pass an empty string when visible text nearby already names it. */
  label?: string;
}) {
  return (
    <span
      className={`${s.logo} ${s[tone]} ${s[size]} ${s[layout]} ${animated ? s.animated : ''}`}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <span className={s.circles} aria-hidden="true">
        {FACES.map(({ label: mood, mood: moodClass, Art }, circle) => (
          <i key={mood} className={s.slot} style={{ '--c': circle } as React.CSSProperties}>
            <span className={`${s.face} ${moodClass}`}>
              <svg viewBox="0 0 64 64" className={s.art} focusable="false">
                <Art />
              </svg>
            </span>
          </i>
        ))}
      </span>
      {wordmark && (
        <svg
          viewBox={WORDMARK_VIEWBOX}
          className={s.word}
          fill="currentColor"
          aria-hidden="true"
          focusable="false"
        >
          <path d={WORDMARK_PATH} />
        </svg>
      )}
    </span>
  );
}
