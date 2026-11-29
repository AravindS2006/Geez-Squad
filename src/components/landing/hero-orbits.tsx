'use client';
/**
 * The five hero circles above the GEEZ SQUAD wordmark. Three sets (gear, fuel, mood)
 * rotate every few seconds; a visitor's choice or hover stops the rotation. Each circle
 * has its own visual style. Reduced motion keeps one set and stops every animation.
 */
import { useEffect, useState } from 'react';
import { orbitSets, ORBIT_SET_ORDER, type OrbitSet } from './orbit-icons';
import s from './landing.module.css';

const STYLES = [s.orbitSolid, s.orbitInk, s.orbitRing, s.orbitGradient, s.orbitDots];
const ROTATE_MS = 7000;

export function HeroOrbits() {
  const [active, setActive] = useState<OrbitSet>('gear');
  const [held, setHeld] = useState(false);
  const [chosen, setChosen] = useState(false);
  useEffect(() => {
    if (held || chosen) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = setInterval(() => {
      setActive((current) => {
        const index = ORBIT_SET_ORDER.indexOf(current);
        return ORBIT_SET_ORDER[(index + 1) % ORBIT_SET_ORDER.length];
      });
    }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [held, chosen]);
  const set = orbitSets[active];
  return (
    <div
      className={s.orbitsWrap}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div className={s.orbitSwitch} role="group" aria-label="Choose what the circles show">
        {ORBIT_SET_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={active === id}
            className={s.orbitTab}
            onClick={() => {
              setActive(id);
              setChosen(true);
            }}
          >
            {orbitSets[id].label}
          </button>
        ))}
      </div>
      <ul
        className={s.orbitRow}
        key={active}
        aria-label={`${set.label}: ${set.icons.map((i) => i.label).join(', ')}`}
      >
        {set.icons.map((icon, index) => (
          <li
            key={icon.id}
            className={`${s.orbit} ${STYLES[index]}`}
            style={{ '--i': index } as React.CSSProperties}
          >
            <span className={s.orbitDisc}>
              <icon.Art />
            </span>
            <span className={s.orbitLabel}>
              <strong>{icon.label}</strong>
              <small>{icon.caption}</small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
