'use client';
/**
 * Two planners: a training week from goal, days, equipment, level and session length (every
 * session opens with mobility, as in the studio), and a daily mobility routine for chosen
 * areas with a follow-along timer. Plans can be copied or taken to a coach.
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Check, Copy, Pause, Play, RotateCcw, SkipForward } from 'lucide-react';
import {
  AREA_LABEL,
  EQUIPMENT_LABEL,
  GOAL_LABEL,
  LEVEL_LABEL,
  mobilityRoutine,
  workoutPlan,
  type Equipment,
  type Level,
  type MobilityArea,
  type TrainingGoal,
} from '@/lib/fitness-tools';
import { AssistantButton } from '@/components/assistant/assistant';
import { Segmented } from './profile';
import s from '../landing.module.css';
import l from './fitness-lab.module.css';

const PROGRAM_FOR: Record<TrainingGoal, string> = {
  'fat-loss': 'Transformation',
  muscle: 'Strength & power',
  strength: 'Strength & power',
  mobility: 'Yoga & mobility',
  fitness: 'HIIT & cardio',
};

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

function useCopy() {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {
        setCopied(false);
      }
    },
  };
}

function WorkoutPlanner({ initialGoal }: { initialGoal: TrainingGoal | null }) {
  const [goal, setGoal] = useState<TrainingGoal>(initialGoal ?? 'fat-loss');
  const [days, setDays] = useState(3);
  const [equipment, setEquipment] = useState<Equipment>('dumbbells');
  const [level, setLevel] = useState<Level>('beginner');
  const [minutes, setMinutes] = useState(45);
  const week = workoutPlan({ goal, days, equipment, level, minutes });
  const { copied, copy } = useCopy();
  const asText = () =>
    [
      `Geez Squad week plan · ${GOAL_LABEL[goal]} · ${days} days · ${minutes} min`,
      ...week.map((day) =>
        day.rest
          ? `${day.weekday}: ${day.name} (${day.warmup})`
          : `${day.weekday}: ${day.name}\n  Warm-up: ${day.warmup}\n${day.blocks
              .map(
                (block) =>
                  `  - ${block.exercise}: ${block.sets} × ${block.reps}, rest ${block.rest}`,
              )
              .join('\n')}${day.finisher ? `\n  Finisher: ${day.finisher}` : ''}`,
      ),
    ].join('\n');
  return (
    <section className={l.planner} aria-labelledby="plan-week-title">
      <h3 id="plan-week-title" className={l.toolTitle}>
        Training week planner
      </h3>
      <div className={l.plannerInputs}>
        <label className={l.field}>
          <span className={l.fieldLabel}>Goal</span>
          <select
            className={l.select}
            value={goal}
            onChange={(event) => setGoal(event.target.value as TrainingGoal)}
          >
            {Object.entries(GOAL_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={l.field}>
          <span className={l.fieldLabel}>Equipment</span>
          <select
            className={l.select}
            value={equipment}
            onChange={(event) => setEquipment(event.target.value as Equipment)}
          >
            {Object.entries(EQUIPMENT_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={l.field}>
          <span className={l.fieldLabel}>Experience</span>
          <select
            className={l.select}
            value={level}
            onChange={(event) => setLevel(event.target.value as Level)}
          >
            {Object.entries(LEVEL_LABEL).map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <div className={l.field}>
          <span className={l.fieldLabel}>Days a week</span>
          <Segmented
            label="Days a week"
            value={String(days)}
            options={['2', '3', '4', '5'].map((value) => ({ value, label: value }))}
            onChange={(value) => setDays(Number(value))}
          />
        </div>
        <div className={l.field}>
          <span className={l.fieldLabel}>Session length</span>
          <Segmented
            label="Session length"
            value={String(minutes)}
            options={['30', '45', '60'].map((value) => ({ value, label: `${value} min` }))}
            onChange={(value) => setMinutes(Number(value))}
          />
        </div>
      </div>
      <ol className={l.week}>
        {week.map((day, index) => (
          <li
            key={day.weekday}
            className={l.day}
            data-rest={day.rest || undefined}
            style={{ '--i': index } as React.CSSProperties}
          >
            <span className={l.dayName}>{day.weekday}</span>
            <strong>{day.name}</strong>
            <small className={l.warm}>{day.warmup}</small>
            {day.blocks.length > 0 && (
              <ul>
                {day.blocks.map((block, blockIndex) => (
                  <li key={`${block.exercise}-${blockIndex}`}>
                    <span>{block.exercise}</span>
                    <b>
                      {block.sets} × {block.reps}
                    </b>
                  </li>
                ))}
              </ul>
            )}
            {day.finisher && <small className={l.finisher}>{day.finisher}</small>}
          </li>
        ))}
      </ol>
      <div className={l.actions}>
        <AssistantButton
          className={s.ctaLime}
          preset={{ intent: 'demo', program: PROGRAM_FOR[goal] }}
        >
          Coach me through this week <ArrowUpRight size={16} aria-hidden="true" />
        </AssistantButton>
        <button type="button" className={s.ctaGhost} onClick={() => void copy(asText())}>
          {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          {copied ? 'Copied' : 'Copy plan'}
        </button>
      </div>
    </section>
  );
}

function RoutineBuilder({ initialAreas }: { initialAreas: MobilityArea[] | null }) {
  const [areas, setAreas] = useState<MobilityArea[]>(initialAreas ?? ['hips', 'spine', 'ankles']);
  const [minutes, setMinutes] = useState(10);
  const routine = useMemo(() => mobilityRoutine(areas, minutes), [areas, minutes]);
  const drills = routine.drills;
  const [running, setRunning] = useState(false);
  const [play, setPlay] = useState({ index: 0, left: drills[0]?.seconds ?? 0 });
  const last = drills.length - 1;
  const finished = play.index >= last && play.left === 0;
  const active = running && !finished;

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      setPlay((current) => {
        if (current.left > 1) return { ...current, left: current.left - 1 };
        const next = current.index + 1;
        if (next > last) return { index: current.index, left: 0 };
        return { index: next, left: drills[next].seconds };
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [active, drills, last]);

  /** A new routine starts the player afresh. */
  function rebuild(nextAreas: MobilityArea[], nextMinutes: number) {
    setAreas(nextAreas);
    setMinutes(nextMinutes);
    setRunning(false);
    setPlay({ index: 0, left: mobilityRoutine(nextAreas, nextMinutes).drills[0]?.seconds ?? 0 });
  }
  const restart = () => setPlay({ index: 0, left: drills[0]?.seconds ?? 0 });
  const index = play.index;
  const left = play.left;
  const current = drills[index];
  const done = finished;
  const toggle = (area: MobilityArea) =>
    rebuild(
      areas.includes(area) ? areas.filter((item) => item !== area) : [...areas, area],
      minutes,
    );

  return (
    <section className={l.planner} aria-labelledby="plan-routine-title">
      <h3 id="plan-routine-title" className={l.toolTitle}>
        Daily mobility routine
      </h3>
      <div className={l.plannerInputs}>
        <div className={l.field}>
          <span className={l.fieldLabel}>Areas</span>
          <div className={l.areaChips} role="group" aria-label="Areas to work on">
            {(Object.keys(AREA_LABEL) as MobilityArea[]).map((area) => (
              <button
                key={area}
                type="button"
                className={l.toolChip}
                aria-pressed={areas.includes(area)}
                onClick={() => toggle(area)}
              >
                {AREA_LABEL[area]}
              </button>
            ))}
          </div>
        </div>
        <div className={l.field}>
          <span className={l.fieldLabel}>Time</span>
          <Segmented
            label="Routine length"
            value={String(minutes)}
            options={['5', '10', '15', '20'].map((value) => ({ value, label: `${value} min` }))}
            onChange={(value) => rebuild(areas, Number(value))}
          />
        </div>
      </div>
      <div className={l.routine}>
        <div className={l.player} aria-live="polite">
          <span className={l.eyebrow}>
            {done ? 'Routine complete' : `Drill ${index + 1} of ${routine.drills.length}`}
          </span>
          <strong className={l.playerName}>
            {done ? 'Nice work. Same time tomorrow?' : current?.name}
          </strong>
          {!done && <small>{current?.cue}</small>}
          <span className={l.playerClock} aria-label={`${left} seconds left`}>
            {clock(left)}
          </span>
          <span className={l.playerBar} aria-hidden="true">
            <i style={{ '--v': current ? 1 - left / current.seconds : 1 } as React.CSSProperties} />
          </span>
          <div className={l.playerControls}>
            <button
              type="button"
              className={s.ctaLime}
              onClick={() => {
                if (done) restart();
                setRunning(done ? true : !active);
              }}
            >
              {active ? (
                <Pause size={18} aria-hidden="true" />
              ) : (
                <Play size={18} aria-hidden="true" />
              )}
              {active
                ? 'Pause'
                : done
                  ? 'Again'
                  : index || left !== current?.seconds
                    ? 'Resume'
                    : 'Start'}
            </button>
            <button
              type="button"
              className={l.iconButton}
              aria-label="Next drill"
              disabled={index >= routine.drills.length - 1}
              onClick={() => setPlay({ index: index + 1, left: drills[index + 1].seconds })}
            >
              <SkipForward size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={l.iconButton}
              aria-label="Restart routine"
              onClick={() => {
                setRunning(false);
                restart();
              }}
            >
              <RotateCcw size={18} aria-hidden="true" />
            </button>
          </div>
        </div>
        <ol className={l.drills}>
          {routine.drills.map((drill, drillIndex) => (
            <li
              key={`${drill.name}-${drillIndex}`}
              data-state={drillIndex < index ? 'done' : drillIndex === index ? 'now' : undefined}
            >
              <span className={l.drillTime}>{clock(drill.seconds)}</span>
              <span>
                <strong>{drill.name}</strong>
                <small>
                  {AREA_LABEL[drill.area]} · {drill.cue}
                </small>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <p className={l.muted}>
        Total {Math.round(routine.seconds / 60)} min. Do it daily, or before every session.
      </p>
    </section>
  );
}

export function Planners({
  initialAreas,
  initialGoal,
}: {
  initialAreas: MobilityArea[] | null;
  initialGoal: TrainingGoal | null;
}) {
  return (
    <div className={l.planners}>
      <RoutineBuilder key={initialAreas?.join(',') ?? 'default'} initialAreas={initialAreas} />
      <WorkoutPlanner key={initialGoal ?? 'default'} initialGoal={initialGoal} />
    </div>
  );
}
