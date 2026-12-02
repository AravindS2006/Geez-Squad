'use client';
/**
 * Live session coach kit: one-tap cues and an interval timer. Both send through the caller's
 * existing cue function (persisted private or class cues); nothing here touches the camera,
 * tracks or LiveKit.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { Minus, Pause, Play, Plus, RotateCcw, Timer } from 'lucide-react';
import {
  INTERVAL_LIMITS,
  INTERVAL_PRESETS,
  QUICK_CUES,
  clampIntervalPlan,
  formatSeconds,
  intervalState,
  matchingPreset,
  phaseCue,
  type IntervalPlan,
} from '@/lib/live-coaching';
import {
  LIVE_TARGET_LIMITS,
  liveModeChoices,
  liveModeLabel,
  type LiveTarget,
} from '@/lib/live-target';
import { exerciseDefinition, type ArmMode, type ExerciseDefinition } from '@/lib/exercise-library';
import { defaultWorkoutConfig } from '@/lib/workout-config';
import type { Block, ExerciseId } from '@/lib/types';
import s from './live-coach-kit.module.css';

export function QuickCues({
  onSend,
  disabled,
  targetName,
}: {
  onSend: (text: string) => Promise<unknown>;
  disabled: boolean;
  targetName?: string | null;
}) {
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className={s.quick}>
      <span className={s.title}>
        One-tap cue{targetName ? ` to ${targetName.split(' ')[0]}` : ' to everyone'}
      </span>
      <div className={s.chips}>
        {QUICK_CUES.map((cue) => (
          <button
            key={cue.id}
            type="button"
            className={s.chip}
            data-group={cue.group}
            data-sent={sent === cue.id || undefined}
            title={cue.text}
            aria-label={`Send: ${cue.text}`}
            disabled={disabled || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSend(cue.text);
                setSent(cue.id);
                window.setTimeout(
                  () => setSent((value) => (value === cue.id ? null : value)),
                  1500,
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {cue.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * The interval timer's state. The room owns it (not the panel tab that shows it), so
 * switching tabs, closing the panel or moving it between docked and floating never stops a
 * running timer. Plan edits apply live: a running timer keeps its elapsed time and continues
 * on the new numbers.
 */
export function useIntervalTimer({
  live,
  onAnnounce,
}: {
  live: boolean;
  onAnnounce: (text: string) => Promise<unknown>;
}) {
  const [plan, setPlanState] = useState<IntervalPlan>(INTERVAL_PRESETS[0]);
  const [elapsed, setElapsed] = useState(0);
  const [running, setRunning] = useState(false);
  const [announce, setAnnounce] = useState(true);
  // performance.now() when the current run (from 0) would have started, and the time banked
  // by a pause; both only read in handlers and the interval callback.
  const startedAt = useRef(0);
  const bankedMs = useRef(0);
  const lastKey = useRef('');
  // Latest props and plan for the interval callback, without restarting the interval.
  const latest = useRef({ live, announce, onAnnounce, plan });
  useEffect(() => {
    latest.current = { live, announce, onAnnounce, plan };
  }, [live, announce, onAnnounce, plan]);
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const current = latest.current;
      const ms = performance.now() - startedAt.current;
      const next = Math.floor(ms / 1000);
      const value = intervalState(current.plan, next);
      setElapsed(next);
      const key = `${value.phase}:${value.round}`;
      if (key !== lastKey.current) {
        lastKey.current = key;
        navigator.vibrate?.(value.phase === 'work' ? [120] : [60, 60, 60]);
        if (current.announce && current.live)
          void current.onAnnounce(phaseCue(current.plan, value));
      }
      if (value.phase === 'done') {
        bankedMs.current = 0;
        setRunning(false);
      }
    };
    const timer = window.setInterval(tick, 250);
    return () => window.clearInterval(timer);
  }, [running]);
  const state = intervalState(plan, elapsed);
  function toggle() {
    if (running) {
      bankedMs.current = performance.now() - startedAt.current;
      setRunning(false);
      return;
    }
    const fresh = elapsed === 0 || state.phase === 'done';
    if (fresh) {
      bankedMs.current = 0;
      setElapsed(0);
      const first = intervalState(plan, 0);
      lastKey.current = `${first.phase}:${first.round}`;
      navigator.vibrate?.([120]);
      if (announce && live) void onAnnounce(phaseCue(plan, first));
    }
    startedAt.current = performance.now() - bankedMs.current;
    setRunning(true);
  }
  function reset() {
    bankedMs.current = 0;
    lastKey.current = '';
    setRunning(false);
    setElapsed(0);
  }
  function setPlan(next: Partial<IntervalPlan>) {
    setPlanState((current) => clampIntervalPlan(next, current));
  }
  return { plan, setPlan, elapsed, running, state, announce, setAnnounce, toggle, reset };
}

export type IntervalTimerControl = ReturnType<typeof useIntervalTimer>;

/** A whole-number field with − and + buttons; a typed value is applied when it is valid. */
function PlanField({
  label,
  unit,
  field,
  value,
  onChange,
}: {
  label: string;
  unit?: string;
  field: keyof IntervalPlan;
  value: number;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const [min, max, step] = INTERVAL_LIMITS[field];
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className={s.planField}>
      <label htmlFor={id}>{unit ? `${label} (${unit})` : label}</label>
      <div className={s.stepper}>
        <button
          type="button"
          aria-label={`Less ${label.toLowerCase()}`}
          disabled={value <= min}
          onClick={() => onChange(value - step)}
        >
          <Minus size={16} aria-hidden="true" />
        </button>
        <input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={step}
          value={draft ?? String(value)}
          onChange={(event) => {
            setDraft(event.target.value);
            const typed = event.target.valueAsNumber;
            if (Number.isFinite(typed) && typed >= min && typed <= max) onChange(typed);
          }}
          onBlur={() => setDraft(null)}
        />
        <button
          type="button"
          aria-label={`More ${label.toLowerCase()}`}
          disabled={value >= max}
          onClick={() => onChange(value + step)}
        >
          <Plus size={16} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function IntervalTimer({ timer }: { timer: IntervalTimerControl }) {
  const { plan, setPlan, elapsed, running, state, announce, setAnnounce, toggle, reset } = timer;
  const preset = matchingPreset(plan);
  const share = state.total ? Math.min(1, elapsed / state.total) : 0;
  const idle = elapsed === 0 && !running;
  return (
    <section className={s.timer} aria-label="Interval timer" data-phase={state.phase}>
      <header>
        <span className={s.title}>
          <Timer size={14} aria-hidden="true" /> Interval timer
        </span>
        <select
          aria-label="Interval format"
          value={preset?.id ?? 'custom'}
          onChange={(event) => {
            const chosen = INTERVAL_PRESETS.find((value) => value.id === event.target.value);
            if (chosen) setPlan(chosen);
          }}
        >
          {INTERVAL_PRESETS.map((value) => (
            <option key={value.id} value={value.id}>
              {value.label}
            </option>
          ))}
          <option value="custom" disabled={!!preset}>
            Custom
          </option>
        </select>
      </header>
      <div className={s.plan}>
        <PlanField
          label="Work"
          unit="s"
          field="workSeconds"
          value={plan.workSeconds}
          onChange={(value) => setPlan({ workSeconds: value })}
        />
        <PlanField
          label="Rest"
          unit="s"
          field="restSeconds"
          value={plan.restSeconds}
          onChange={(value) => setPlan({ restSeconds: value })}
        />
        <PlanField
          label="Rounds"
          field="rounds"
          value={plan.rounds}
          onChange={(value) => setPlan({ rounds: value })}
        />
      </div>
      <div className={s.face} role="timer" aria-live="off">
        <b>{idle ? formatSeconds(plan.workSeconds) : formatSeconds(state.remaining)}</b>
        <span>
          {state.phase === 'done'
            ? 'Done'
            : idle
              ? 'Ready'
              : `${state.phase === 'work' ? 'Work' : 'Rest'} · round ${state.round}/${plan.rounds}`}
        </span>
      </div>
      <div className={s.bar} aria-hidden="true">
        <i style={{ width: `${share * 100}%` }} />
      </div>
      <div className={s.controls}>
        <button type="button" className="button outline" onClick={toggle}>
          {running ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {running ? 'Pause' : elapsed && state.phase !== 'done' ? 'Resume' : 'Start'}
        </button>
        <button
          type="button"
          className="button outline"
          aria-label="Reset timer"
          disabled={!elapsed && !running}
          onClick={reset}
        >
          <RotateCcw size={16} aria-hidden="true" />
        </button>
        <label className={s.toggle}>
          <input
            type="checkbox"
            checked={announce}
            onChange={(event) => setAnnounce(event.target.checked)}
          />
          Announce Work/Rest in the session
        </label>
      </div>
      <p className={s.hint}>Changes apply right away, even while the timer runs.</p>
    </section>
  );
}

/**
 * The coach's live choice for the current movement: which side the counting assistant
 * follows (for limb movements) and the sets × reps or seconds target. Each tap is one
 * `target` control; trainees never see these settings.
 */
export function LiveTargetControls({
  exercise,
  customExercises,
  block,
  chosenMode,
  audience,
  disabled,
  onChange,
}: {
  exercise: ExerciseId;
  customExercises: ExerciseDefinition[];
  block: Block | undefined;
  chosenMode: ArmMode | null;
  /** Enrolled trainees' names: the target is one session-wide setting for all of them. */
  audience: string[];
  disabled: boolean;
  onChange: (target: LiveTarget) => void;
}) {
  const definition = exerciseDefinition(exercise, customExercises);
  const modes = liveModeChoices(exercise, customExercises);
  const defaults = defaultWorkoutConfig(exercise);
  // Same fallback as the trainee's analyzer (withAssistantArmMode) when nothing is chosen.
  const mode =
    chosenMode ??
    block?.armMode ??
    (modes.includes('alternating') ? 'alternating' : (modes[0] ?? null));
  const sets = block?.sets ?? defaults.sets;
  const reps = block?.reps ?? defaults.target;
  const seconds = definition.targetUnit === 'seconds';
  const [setMin, setMax] = LIVE_TARGET_LIMITS.sets;
  const [repMin, repMax] = LIVE_TARGET_LIMITS.reps;
  const repStep = seconds ? 5 : 1;
  const groupId = useId();
  return (
    <section className={s.target} aria-label="Assistant target">
      <p className={s.hint}>
        {audience.length > 1
          ? `Applies to all ${audience.length} trainees in this session. For one trainee, send a personal cue from Coach tools.`
          : audience.length === 1
            ? `Applies to ${audience[0]}.`
            : 'Applies to everyone who joins this session.'}
      </p>
      {modes.length > 0 && (
        <div className={s.modes} role="group" aria-labelledby={`${groupId}-mode`}>
          <span id={`${groupId}-mode`} className={s.title}>
            Side to count
          </span>
          <div className={s.modeRow}>
            {modes.map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                disabled={disabled}
                onClick={() => onChange({ armMode: value })}
              >
                {liveModeLabel(exercise, value)}
              </button>
            ))}
          </div>
          {!chosenMode && !block?.armMode && (
            <small>Counting {liveModeLabel(exercise, mode!).toLowerCase()} until you choose.</small>
          )}
        </div>
      )}
      <div className={s.plan}>
        <div className={s.planField}>
          <span id={`${groupId}-sets`}>Sets</span>
          <div className={s.stepper} role="group" aria-labelledby={`${groupId}-sets`}>
            <button
              type="button"
              aria-label="One set fewer"
              disabled={disabled || sets <= setMin}
              onClick={() => onChange({ sets: sets - 1 })}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <output aria-live="polite">{sets}</output>
            <button
              type="button"
              aria-label="One set more"
              disabled={disabled || sets >= setMax}
              onClick={() => onChange({ sets: sets + 1 })}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
        <div className={s.planField}>
          <span id={`${groupId}-reps`}>{seconds ? 'Seconds' : 'Reps'}</span>
          <div className={s.stepper} role="group" aria-labelledby={`${groupId}-reps`}>
            <button
              type="button"
              aria-label={seconds ? 'Fewer seconds' : 'One rep fewer'}
              disabled={disabled || reps <= repMin}
              onClick={() => onChange({ reps: Math.max(repMin, reps - repStep) })}
            >
              <Minus size={16} aria-hidden="true" />
            </button>
            <output aria-live="polite">{reps}</output>
            <button
              type="button"
              aria-label={seconds ? 'More seconds' : 'One rep more'}
              disabled={disabled || reps >= repMax}
              onClick={() => onChange({ reps: Math.min(repMax, reps + repStep) })}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
