'use client';
/**
 * The five hero circles: the Geez Squad logo, brought to life. Each glossy circle holds an
 * animated illustration. Fuel leads and the circles switch between Fuel and Mood
 * continuously; hovering or focusing them holds the current set, the Pause button stops the
 * switching, and reduced motion keeps Fuel with every animation stopped.
 */
import { useEffect, useState } from 'react';
import { Pause, Play } from 'lucide-react';
import { orbitSets, ORBIT_SET_ORDER, type OrbitSet } from './orbit-icons';
import s from './landing.module.css';

const ROTATE_MS = 5500;

export function HeroOrbits() {
  const [active, setActive] = useState<OrbitSet>('fuel');
  const [held, setHeld] = useState(false);
  const [paused, setPaused] = useState(false);
  // Once the visitor uses Pause/Play, that choice wins over the hover/focus hold: otherwise
  // the pointer resting on (or focus staying in) the button kept it held after Play.
  const [chosen, setChosen] = useState(false);
  const [reduced, setReduced] = useState(false);
  // Bumped on a manual choice so the next automatic switch waits a full interval.
  const [cycle, setCycle] = useState(0);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(!!media?.matches);
    update();
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (paused || reduced || (held && !chosen)) return;
    const timer = setInterval(() => {
      setActive((current) => {
        const index = ORBIT_SET_ORDER.indexOf(current);
        return ORBIT_SET_ORDER[(index + 1) % ORBIT_SET_ORDER.length];
      });
    }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [held, chosen, paused, reduced, cycle]);
  const set = orbitSets[active];
  return (
    <div className={s.orbitsWrap} data-paused={paused || reduced ? 'true' : undefined}>
      <ul
        className={s.orbitRow}
        aria-label={`${set.label}: ${set.icons.map((i) => i.label).join(', ')}`}
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
      >
        {set.icons.map((icon, index) => (
          <li key={index} className={s.orbit} style={{ '--i': index } as React.CSSProperties}>
            <span className={s.orbitHalo} aria-hidden="true" />
            <span className={s.orbitDisc} key={`${active}-${icon.id}`}>
              <span className={s.orbitArt}>
                <icon.Art />
              </span>
              <span className={s.orbitShine} aria-hidden="true" />
            </span>
            <span className={s.orbitLabel} key={`${active}-${icon.id}-label`}>
              <strong>{icon.label}</strong>
              <small>{icon.caption}</small>
            </span>
          </li>
        ))}
      </ul>
      <div
        className={s.orbitSwitch}
        role="group"
        aria-label="Choose what the circles show"
        onFocus={() => setHeld(true)}
        onBlur={() => setHeld(false)}
      >
        {ORBIT_SET_ORDER.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={active === id}
            className={s.orbitTab}
            onClick={() => {
              setActive(id);
              setCycle((value) => value + 1);
            }}
          >
            {orbitSets[id].label}
          </button>
        ))}
        {!reduced && (
          <button
            type="button"
            className={s.orbitPause}
            aria-label={paused ? 'Resume switching' : 'Pause switching'}
            aria-pressed={paused}
            onClick={() => {
              setChosen(true);
              setPaused((value) => !value);
              setCycle((value) => value + 1);
            }}
          >
            {paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
          </button>
        )}
      </div>
    </div>
  );
}
