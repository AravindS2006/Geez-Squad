/**
 * The Geez Squad logo: five 3D emoji faces above the GEEZ SQUAD stencil wordmark. The faces are
 * the brand's own rendered emoji (one transparent sprite, `public/images/geez-emoji.webp`):
 * side-eye with a raised palm, angry, pleading, sad with a tear, and a smug thumbs-up. Each one
 * moves to act out its mood (glancing aside, fuming red, tilting, drooping, bouncing),
 * with a specular glint and a ground shadow. `animated` adds a bobbing wave, a pop along the row
 * and a coin-flip spin on hover. `tone` only sets the wordmark colour: `light` for dark backgrounds,
 * `ink` for light surfaces. Reduced motion shows the faces still.
 */
import s from './geez-logo.module.css';
import { WORDMARK_PATH, WORDMARK_VIEWBOX } from './geez-wordmark-path';

const FACES = [
  { label: 'side-eye', mood: s.hmm },
  { label: 'angry', mood: s.angry },
  { label: 'pleading', mood: s.pleading },
  { label: 'sad', mood: s.sad },
  { label: 'thumbs up', mood: s.thumbsUp },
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
        {FACES.map(({ label: mood, mood: moodClass }, circle) => (
          <i key={mood} className={s.slot} style={{ '--c': circle } as React.CSSProperties}>
            <span className={`${s.face} ${moodClass}`} />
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
