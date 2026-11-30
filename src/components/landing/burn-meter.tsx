'use client';
/**
 * Burn meter: pick a workout, minutes and body weight and watch the estimated calories count
 * up, with a flame that grows and the same energy shown as familiar Chennai foods. An estimate
 * (MET formula), labelled as one.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { ACTIVITIES, burnedKcal, foodEquivalents } from '@/lib/calorie-math';
import { AssistantButton } from '@/components/assistant/assistant';
import s from './landing.module.css';

/** Counts smoothly from the shown value to `value` (instantly under reduced motion). */
function useCountUp(value: number) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const start = from.current;
    if (reduced || start === value) {
      from.current = value;
      setShown(value);
      return;
    }
    const began = performance.now();
    let frame = 0;
    const tick = (time: number) => {
      const t = Math.min(1, (time - began) / 600);
      const eased = 1 - (1 - t) ** 3;
      const next = Math.round(start + (value - start) * eased);
      from.current = next;
      setShown(next);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return shown;
}

export function BurnMeter() {
  const [activity, setActivity] = useState(ACTIVITIES[1]);
  const [minutes, setMinutes] = useState(30);
  const [weight, setWeight] = useState(70);
  const kcal = burnedKcal(activity.met, weight, minutes);
  const shown = useCountUp(kcal);
  const foods = foodEquivalents(kcal).slice(0, 3);
  const id = useId();
  const heat = Math.min(1, kcal / 700);
  return (
    <article className={s.playCard} aria-labelledby={`${id}-title`}>
      <header className={s.playHead}>
        <span className={s.playKicker}>Burn meter</span>
        <h3 id={`${id}-title`}>What does a session burn?</h3>
      </header>
      <div className={s.burnActivities} role="group" aria-label="Workout">
        {ACTIVITIES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={s.burnChip}
            aria-pressed={item.id === activity.id}
            onClick={() => setActivity(item)}
          >
            <span aria-hidden="true">{item.emoji}</span> {item.label}
          </button>
        ))}
      </div>
      <div className={s.burnSliders}>
        <label className={s.burnSlider}>
          <span>
            Minutes <b>{minutes}</b>
          </span>
          <input
            type="range"
            min={10}
            max={90}
            step={5}
            value={minutes}
            onChange={(event) => setMinutes(Number(event.target.value))}
          />
        </label>
        <label className={s.burnSlider}>
          <span>
            Your weight <b>{weight} kg</b>
          </span>
          <input
            type="range"
            min={40}
            max={130}
            step={1}
            value={weight}
            onChange={(event) => setWeight(Number(event.target.value))}
          />
        </label>
      </div>
      <div className={s.burnResult} style={{ '--heat': heat } as React.CSSProperties}>
        <span className={s.burnFlame} aria-hidden="true">
          <svg viewBox="0 0 64 80">
            <path d="M32 2c4 14 24 22 24 44 0 16-11 30-24 30S8 62 8 46c0-11 6-18 10-24 0 9 5 13 9 13-2-13 2-24 5-33z" />
            <path
              className={s.burnFlameCore}
              d="M32 34c2 7 12 11 12 22 0 8-5 14-12 14s-12-6-12-14c0-5 3-9 5-12 0 4 2 6 4 6-1-6 1-11 3-16z"
            />
          </svg>
        </span>
        <p className={s.burnNumber} aria-live="polite">
          <b>{shown}</b> kcal
          <small>
            about, for {minutes} min of {activity.label.toLowerCase()} at {weight} kg
          </small>
        </p>
      </div>
      {foods.length > 0 && (
        <ul className={s.burnFoods} aria-label="The same energy as">
          {foods.map((food, i) => (
            <li key={`${food.id}-${food.count}`} style={{ '--i': i } as React.CSSProperties}>
              <span aria-hidden="true">{food.emoji}</span> {food.text}
            </li>
          ))}
        </ul>
      )}
      <div className={s.burnFoot}>
        <small>Estimate from the MET formula; real burn varies by person and effort.</small>
        <AssistantButton className={s.ctaGhost} preset={{ intent: 'demo' }}>
          Burn it with a coach <ArrowUpRight size={16} aria-hidden="true" />
        </AssistantButton>
      </div>
    </article>
  );
}
