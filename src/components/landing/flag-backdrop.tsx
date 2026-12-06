/**
 * The hero's backdrop: the flags of the five countries Geez Squad coaches in, as tall silk
 * panels that ripple in slow light, India in the middle and largest, with route lines between
 * the cities and a dark vignette so the headline always reads. Decorative only (aria-hidden);
 * reduced motion keeps everything still.
 */
import { COUNTRIES } from '@/components/country-flags';
import f from './flag-backdrop.module.css';

/** India leads in the centre; the others fan out to either side. */
const ORDER = ['us', 'uk', 'in', 'ae', 'au'] as const;

export function FlagBackdrop() {
  const flags = ORDER.map((id) => COUNTRIES.find((country) => country.id === id)!);
  return (
    <div className={f.backdrop} aria-hidden="true">
      <div className={f.stage}>
        {flags.map(({ id, Flag, city }, index) => (
          <figure
            key={id}
            className={f.panel}
            data-country={id}
            style={{ '--i': index, '--d': Math.abs(index - 2) } as React.CSSProperties}
          >
            <span className={f.cloth}>
              <Flag className={f.flagArt} />
              <span className={f.ripple} />
            </span>
            <figcaption className={f.city}>{city}</figcaption>
          </figure>
        ))}
      </div>
      <svg className={f.routes} viewBox="0 0 1000 400" preserveAspectRatio="none">
        <path d="M120 300 C 300 120, 420 120, 500 210" />
        <path d="M290 250 C 380 110, 460 120, 500 210" />
        <path d="M500 210 C 560 120, 650 120, 710 250" />
        <path d="M500 210 C 640 70, 800 110, 880 300" />
      </svg>
      <span className={f.grain} />
      <span className={f.vignette} />
    </div>
  );
}
