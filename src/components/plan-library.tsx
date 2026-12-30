'use client';
/**
 * Workout plans and the movement library as cards with a moving figure: each plan shows its
 * exercises, sets and an estimated duration; each library movement shows how it is measured
 * (camera beta, manual or timed). Figures move on hover or keyboard focus.
 */
import { useState } from 'react';
import { ArrowUpRight, Camera, Clock3, Hand } from 'lucide-react';
import type { ExerciseDefinition } from '@/lib/exercise-library';
import type { Plan } from '@/lib/types';
import { ExerciseFigure } from './exercise-figure';
import s from './plan-library.module.css';

const CAPABILITY: Record<string, { label: string; icon: typeof Camera }> = {
  validated: { label: 'Camera counted', icon: Camera },
  beta: { label: 'Camera beta', icon: Camera },
  manual: { label: 'Coach logged', icon: Hand },
  timed: { label: 'Timed', icon: Clock3 },
};

/** Rough minutes: about 3 s per rep or the timed seconds, plus rest between sets. */
function planMinutes(plan: Plan) {
  const seconds = plan.blocks.reduce(
    (sum, block) =>
      sum +
      block.sets * (block.targetUnit === 'seconds' ? block.reps : block.reps * 3) +
      Math.max(0, block.sets - 1) * block.rest,
    0,
  );
  return Math.max(5, Math.round(seconds / 60));
}

export function PlanCard({
  plan,
  index,
  name,
  onOpen,
}: {
  plan: Plan;
  index: number;
  name: (id: string) => string;
  onOpen: () => void;
}) {
  const [active, setActive] = useState(false);
  const first = plan.blocks[0]?.exercise ?? 'squat';
  const sets = plan.blocks.reduce((total, block) => total + block.sets, 0);
  return (
    <button
      type="button"
      className={s.plan}
      data-tone={index % 3}
      onClick={onOpen}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
    >
      <span className={s.planCover}>
        <ExerciseFigure exercise={first} animate={active} className={s.planFigure} />
        <span className={s.planCount}>{plan.blocks.length} exercises</span>
        <ArrowUpRight className={s.planArrow} size={20} aria-hidden="true" />
      </span>
      <span className={s.planBody}>
        <h3>{plan.name}</h3>
        {plan.description && <small>{plan.description}</small>}
        <span className={s.planMeta}>
          <b>{sets}</b> sets · <b>~{planMinutes(plan)}</b> min
        </span>
        <span className={s.planChips} aria-label="Exercises">
          {plan.blocks.slice(0, 4).map((block, i) => (
            <i key={`${block.exercise}-${i}`}>{name(block.exercise)}</i>
          ))}
          {plan.blocks.length > 4 && <i>+{plan.blocks.length - 4}</i>}
        </span>
      </span>
    </button>
  );
}

export function ExerciseTile({
  exercise,
  coach,
  onPractice,
}: {
  exercise: ExerciseDefinition;
  coach: boolean;
  onPractice: () => void;
}) {
  const [active, setActive] = useState(false);
  const mode = coach ? exercise.capability : exercise.targetUnit === 'seconds' ? 'timed' : 'manual';
  const capability = coach
    ? CAPABILITY[mode]
    : mode === 'timed'
      ? { label: 'Timed activity', icon: Clock3 }
      : { label: 'Manual repetitions', icon: Hand };
  return (
    <button
      type="button"
      className={s.tile}
      data-group={exercise.group}
      onClick={onPractice}
      onPointerEnter={() => setActive(true)}
      onPointerLeave={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      aria-label={`${exercise.name}: practise with ${capability.label.toLowerCase()}`}
    >
      <span className={s.tileCover}>
        <ExerciseFigure
          exercise={exercise.id}
          group={exercise.group}
          animate={active}
          className={s.tileFigure}
        />
        <span className={s.badge} data-capability={mode}>
          <capability.icon size={12} aria-hidden="true" /> {capability.label}
        </span>
      </span>
      <span className={s.tileBody}>
        <h3>{exercise.name}</h3>
        <small>
          {exercise.group} · {exercise.equipment}
        </small>
        <span className={s.tileView}>
          {exercise.view}
          <ArrowUpRight size={14} aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}
