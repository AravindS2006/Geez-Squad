/**
 * The Geez Squad "G" mark (same geometry as public/icon.svg): a graphite tile, the white G
 * and the volt dot. `animated` draws the G in and pulses the dot; reduced motion keeps it
 * still. Used by the assistant launcher and header.
 */
import s from './geez-mark.module.css';

export function GeezMark({
  size = 32,
  animated = false,
  className = '',
}: {
  size?: number;
  animated?: boolean;
  className?: string;
}) {
  return (
    <svg
      className={`${s.mark} ${animated ? s.animated : ''} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      aria-hidden="true"
      focusable="false"
    >
      <rect width="64" height="64" rx="15" className={s.tile} />
      <path
        className={s.g}
        d="M37.47 16.96A16 16 0 1 0 48 32H33"
        fill="none"
        strokeWidth="7"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={100}
      />
      <circle className={s.dot} cx="45.11" cy="22.82" r="4" />
    </svg>
  );
}
