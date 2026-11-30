/**
 * The Geez Squad logo: five glossy circles above the GEEZ SQUAD wordmark, drawn in CSS so it
 * stays sharp at any size. `tone="light"` is white circles for dark backgrounds (the brand's
 * own artwork); `tone="ink"` is graphite circles for light surfaces.
 */
import s from './geez-logo.module.css';

export function GeezLogo({
  tone = 'light',
  size = 'md',
  wordmark = true,
  layout = 'stacked',
  animated = false,
  label = 'Geez Squad',
}: {
  tone?: 'light' | 'ink';
  size?: 'xs' | 'sm' | 'md' | 'lg';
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
        <i />
        <i />
        <i />
        <i />
        <i />
      </span>
      {wordmark && (
        <span className={s.word} aria-hidden="true">
          GEEZ SQUAD
        </span>
      )}
    </span>
  );
}
