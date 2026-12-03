'use client';
/**
 * The five hero circles: the Geez Squad logo as a goal picker. Each glossy circle is a goal
 * the visitor can tap; the card below answers at once with what their first week looks like
 * (from the same planner as the Fitness Lab) and opens the full planner on that goal. The
 * looping motion has a Pause button and stops under reduced motion.
 */
import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, Pause, Play } from 'lucide-react';
import { workoutPlan, type TrainingGoal } from '@/lib/fitness-tools';
import { AssistantButton } from '@/components/assistant/assistant';
import { openFitnessLab } from './fitness-lab/open-lab';
import { Barbell, Flame, Flex, SkipRope, Stretch } from './orbit-icons';
import s from './landing.module.css';

const GOALS: {
  id: TrainingGoal;
  label: string;
  caption: string;
  promise: string;
  program: string;
  Art: () => React.JSX.Element;
}[] = [
  {
    id: 'fat-loss',
    label: 'Lose fat',
    caption: 'Burn and lean out',
    promise: 'Strength circuits and conditioning that burn fat and keep your muscle.',
    program: 'Transformation',
    Art: Flame,
  },
  {
    id: 'muscle',
    label: 'Build muscle',
    caption: 'Shape and size',
    promise: 'Progressive hypertrophy blocks, coached rep by rep.',
    program: 'Strength & power',
    Art: Flex,
  },
  {
    id: 'strength',
    label: 'Get strong',
    caption: 'Lift heavier, safely',
    promise: 'Big lifts built on mobility first, so the weight goes up without the pain.',
    program: 'Strength & power',
    Art: Barbell,
  },
  {
    id: 'mobility',
    label: 'Move better',
    caption: 'Pain-free range',
    promise: 'Open hips, spine and shoulders, then make that range strong.',
    program: 'Yoga & mobility',
    Art: Stretch,
  },
  {
    id: 'fitness',
    label: 'Get fit',
    caption: 'Stamina for life',
    promise: 'Mixed strength and cardio that makes everyday life feel easy.',
    program: 'HIIT & cardio',
    Art: SkipRope,
  },
];

const DAYS = 3;

export function HeroGoals() {
  const [goal, setGoal] = useState<TrainingGoal>('fat-loss');
  const [paused, setPaused] = useState(false);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(!!media?.matches);
    update();
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, []);
  const chosen = GOALS.find((item) => item.id === goal) ?? GOALS[0];
  const week = workoutPlan({
    goal,
    days: DAYS,
    equipment: 'dumbbells',
    level: 'beginner',
    minutes: 45,
  });

  return (
    <div className={s.orbitsWrap} data-paused={paused || reduced ? 'true' : undefined}>
      <div className={s.goalAsk}>
        <span id="hero-goal-title">What do you want to change?</span>
        {!reduced && (
          <button
            type="button"
            className={s.orbitPause}
            aria-label={paused ? 'Resume motion' : 'Pause motion'}
            aria-pressed={paused}
            onClick={() => setPaused((value) => !value)}
          >
            {paused ? (
              <Play size={14} aria-hidden="true" />
            ) : (
              <Pause size={14} aria-hidden="true" />
            )}
          </button>
        )}
      </div>
      <ul className={s.orbitRow} aria-labelledby="hero-goal-title">
        {GOALS.map(({ id, label, caption, Art }, index) => (
          <li key={id} className={s.orbit} style={{ '--i': index } as React.CSSProperties}>
            <button
              type="button"
              className={s.goalButton}
              aria-pressed={goal === id}
              aria-controls="hero-goal-preview"
              onClick={() => setGoal(id)}
            >
              {/* Only the disc floats: the button itself stays still, so it is easy to tap. */}
              <span className={s.goalFloat} aria-hidden="true">
                <span className={s.orbitHalo} />
                <span className={s.orbitDisc}>
                  <span className={s.orbitArt}>
                    <Art />
                  </span>
                  <span className={s.orbitShine} />
                </span>
              </span>
              <span className={s.orbitLabel}>
                <strong>{label}</strong>
                <small>{caption}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className={s.goalPreview} id="hero-goal-preview" aria-live="polite">
        <div className={s.goalCopy} key={goal}>
          <span className={s.goalEyebrow}>Your first week · {DAYS} coached sessions · 45 min</span>
          <strong>{chosen.promise}</strong>
        </div>
        <ol className={s.goalWeek} aria-label="Your first week">
          {week.map((day, index) => (
            <li
              key={`${goal}-${day.weekday}`}
              data-rest={day.rest || undefined}
              style={{ '--i': index } as React.CSSProperties}
            >
              <b>{day.weekday}</b>
              <span>{day.rest ? 'Recover' : day.name}</span>
            </li>
          ))}
        </ol>
        <div className={s.goalActions}>
          <button
            type="button"
            className={s.ctaLime}
            onClick={() => openFitnessLab({ tab: 'planners', goal })}
          >
            Build my full week <ArrowRight size={18} aria-hidden="true" />
          </button>
          <AssistantButton
            className={s.ctaGhost}
            preset={{ intent: 'demo', program: chosen.program }}
          >
            Try it free <ArrowUpRight size={16} aria-hidden="true" />
          </AssistantButton>
        </div>
      </div>
    </div>
  );
}
