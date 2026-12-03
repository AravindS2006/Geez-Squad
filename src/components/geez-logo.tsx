/**
 * The Geez Squad logo: five glossy circles above the GEEZ SQUAD wordmark, drawn in CSS and
 * inline SVG so it stays sharp at any size. Each circle cycles through what the studio is
 * about: workout equipment, then food, then how training makes you feel, flipping from one to
 * the next in a staggered wave. `tone="light"` is white circles for dark backgrounds (the
 * brand's own artwork); `tone="ink"` is graphite circles for light surfaces. `animated` adds a
 * bob and glow. Reduced motion shows the equipment glyphs, still.
 *
 * `variant="flags"` fills the five circles with the flags of the countries the studio coaches
 * in (India, the US, the UK, the UAE and Australia), each with a glossy sheen and a slow
 * ripple, for the public landing page.
 */
import { COUNTRIES } from './country-flags';
import s from './geez-logo.module.css';

type Glyph = { label: string; art: React.JSX.Element };

const line = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2.2,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** Per circle: [equipment, food, mood]. 24×24 artwork in currentColor. */
const GLYPHS: [Glyph, Glyph, Glyph][] = [
  [
    {
      label: 'dumbbell',
      art: <path d="M3 9h2v6H3zM5.5 7.5h2.5v9H5.5zM16 7.5h2.5v9H16zM19 9h2v6h-2zM8 11h8v2H8z" />,
    },
    {
      label: 'apple',
      art: (
        <>
          <path d="M12 7.5c-2-1.5-7-1.6-7 4.2 0 4.5 3 8.8 5 8.8 1 0 1.3-.5 2-.5s1 .5 2 .5c2 0 5-4.3 5-8.8 0-5.8-5-5.7-7-4.2z" />
          <path d="M12.6 6.4c.2-2.2 1.8-3.6 3.8-3.5-.2 2-1.7 3.4-3.8 3.5z" />
        </>
      ),
    },
    {
      label: 'smile',
      art: (
        <>
          <circle cx="12" cy="12" r="8.5" {...line} />
          <circle cx="9" cy="10" r="1.4" />
          <circle cx="15" cy="10" r="1.4" />
          <path d="M8.2 14c2 2.6 5.6 2.6 7.6 0" {...line} />
        </>
      ),
    },
  ],
  [
    {
      label: 'kettlebell',
      art: (
        <>
          <path d="M8.3 9.2a3.7 3.7 0 0 1 7.4 0" {...line} strokeWidth={2.4} />
          <path d="M12 8.6c3.9 0 6.5 2.7 6.5 6.4 0 2.2-.9 3.9-2.2 5.1H7.7c-1.3-1.2-2.2-2.9-2.2-5.1 0-3.7 2.6-6.4 6.5-6.4z" />
        </>
      ),
    },
    {
      label: 'water',
      art: (
        <path d="M12 2.8c3.6 4.6 6.2 7.9 6.2 11.2a6.2 6.2 0 0 1-12.4 0c0-3.3 2.6-6.6 6.2-11.2z" />
      ),
    },
    {
      label: 'fired up',
      art: (
        <path d="M12 2c1 4 6.2 6 6.2 11.6a6.2 6.2 0 0 1-12.4 0c0-3.1 2-5.1 3-7.1 0 2.5 1.2 3.6 2.3 3.6C10.6 7.2 11.3 4.6 12 2z" />
      ),
    },
  ],
  [
    {
      label: 'weight plate',
      art: (
        <path
          fillRule="evenodd"
          d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 6.4a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z"
        />
      ),
    },
    {
      label: 'bowl',
      art: (
        <>
          <path d="M3 11.5h18c0 4.8-4 8.5-9 8.5s-9-3.7-9-8.5z" />
          <path d="M9 3.5c-1 1.5 1 2 0 3.6M15 3.5c-1 1.5 1 2 0 3.6" {...line} strokeWidth={1.8} />
        </>
      ),
    },
    {
      label: 'heart',
      art: (
        <path d="M12 20.5s-7.8-4.7-7.8-10.3A4.4 4.4 0 0 1 12 7.6a4.4 4.4 0 0 1 7.8 2.6c0 5.6-7.8 10.3-7.8 10.3z" />
      ),
    },
  ],
  [
    {
      label: 'skipping rope',
      art: (
        <>
          <path d="M6.5 3.5v6M17.5 3.5v6" {...line} strokeWidth={3.4} />
          <path d="M6.5 10c0 10.5 11 10.5 11 0" {...line} />
        </>
      ),
    },
    {
      label: 'protein shake',
      art: (
        <>
          <path d="M8 2.8h8v3.2H8z" />
          <path d="M7.4 7.2h9.2l-1.1 13.5H8.5z" />
        </>
      ),
    },
    {
      label: 'energy',
      art: <path d="M13.4 2 5 13.6h6.1L10.4 22l8.4-11.6h-6.1z" />,
    },
  ],
  [
    {
      label: 'stopwatch',
      art: (
        <>
          <path d="M9.5 2h5" {...line} />
          <circle cx="12" cy="13.5" r="7.5" {...line} />
          <path d="M12 13.5V9.5M18 6.5l1.4-1.4" {...line} />
        </>
      ),
    },
    {
      label: 'coconut',
      art: (
        <>
          <path d="M14.8 2.5 12.6 10" {...line} />
          <circle cx="12" cy="14.5" r="7" />
        </>
      ),
    },
    {
      label: 'champion',
      art: (
        <>
          <path d="M7 3h10v5a5 5 0 0 1-10 0z" />
          <path d="M11 13h2v4h-2zM8 18h8v3H8z" />
          <path
            d="M7 5H4.2c0 3 1.5 4.6 3.4 4.6M17 5h2.8c0 3-1.5 4.6-3.4 4.6"
            {...line}
            strokeWidth={1.8}
          />
        </>
      ),
    },
  ],
];

export function GeezLogo({
  tone = 'light',
  size = 'md',
  wordmark = true,
  layout = 'stacked',
  animated = false,
  label = 'Geez Squad',
  variant = 'glyphs',
}: {
  tone?: 'light' | 'ink';
  size?: 'xs' | 'sm' | 'nav' | 'md' | 'lg';
  wordmark?: boolean;
  layout?: 'stacked' | 'inline';
  animated?: boolean;
  /** Accessible name; pass an empty string when visible text nearby already names it. */
  label?: string;
  /** What fills the circles: training glyphs, or the five country flags. */
  variant?: 'glyphs' | 'flags';
}) {
  return (
    <span
      className={`${s.logo} ${s[tone]} ${s[size]} ${s[layout]} ${animated ? s.animated : ''} ${variant === 'flags' ? s.flags : ''}`}
      role={label ? 'img' : undefined}
      aria-label={label || undefined}
      aria-hidden={label ? undefined : true}
    >
      <span className={s.circles} aria-hidden="true">
        {variant === 'flags' &&
          COUNTRIES.map(({ id, Flag }, circle) => (
            <i key={id} style={{ '--c': circle } as React.CSSProperties} data-country={id}>
              <Flag className={s.flag} />
            </i>
          ))}
        {variant === 'glyphs' &&
          GLYPHS.map((set, circle) => (
            <i key={circle} style={{ '--c': circle } as React.CSSProperties}>
              {size !== 'xs' &&
                set.map((glyph, index) => (
                  <svg
                    key={glyph.label}
                    viewBox="0 0 24 24"
                    className={s.glyph}
                    style={{ '--g': index } as React.CSSProperties}
                    fill="currentColor"
                    focusable="false"
                  >
                    {glyph.art}
                  </svg>
                ))}
            </i>
          ))}
      </span>
      {wordmark && (
        <span className={s.word} aria-hidden="true">
          GEEZ SQUAD
        </span>
      )}
    </span>
  );
}
