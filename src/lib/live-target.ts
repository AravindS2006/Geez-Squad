/**
 * The coach's live choice for the current movement in a live session: which limb mode the
 * counting assistant uses (left, right, both or alternating) and the sets × reps (or seconds)
 * target. Stored on `ClassSession.liveTarget`, cleared whenever the coach changes the
 * movement, and merged over the active plan block (or the movement's defaults) for the
 * trainee's discreet analyzer. Pure, so it can be unit tested.
 */
import { z } from 'zod';
import {
  exerciseDefinition,
  limbModeLabel,
  type ArmMode,
  type ExerciseDefinition,
} from './exercise-library';
import { defaultWorkoutConfig } from './workout-config';
import type { Block, ExerciseId } from './types';

/** Same bounds as the analyzer (`normalizeWorkoutConfig`): 1–10 sets, 1–120 reps or seconds. */
export const LIVE_TARGET_LIMITS = { sets: [1, 10], reps: [1, 120] } as const;

export const liveTargetSchema = z
  .object({
    armMode: z.enum(['left', 'right', 'both', 'alternating']).optional(),
    sets: z
      .number()
      .int()
      .min(LIVE_TARGET_LIMITS.sets[0])
      .max(LIVE_TARGET_LIMITS.sets[1])
      .optional(),
    reps: z
      .number()
      .int()
      .min(LIVE_TARGET_LIMITS.reps[0])
      .max(LIVE_TARGET_LIMITS.reps[1])
      .optional(),
  })
  .strict();
export type LiveTarget = z.infer<typeof liveTargetSchema>;

/** A stored value, or null when there is none or it is unreadable (never trusted blindly). */
export function parseLiveTarget(value: unknown): LiveTarget | null {
  const parsed = liveTargetSchema.safeParse(value);
  return parsed.success && Object.keys(parsed.data).length ? parsed.data : null;
}

/** The modes the coach can choose for a movement; empty when it has no limb choice. */
export function liveModeChoices(exercise: ExerciseId, custom: ExerciseDefinition[] = []) {
  const modes = exerciseDefinition(exercise, custom).modes;
  return modes.length > 1 ? modes : [];
}

/** True when the mode is one this movement supports. */
export function isLiveModeAllowed(
  exercise: ExerciseId,
  mode: ArmMode,
  custom: ExerciseDefinition[] = [],
) {
  return exerciseDefinition(exercise, custom).modes.includes(mode);
}

/** "Left arm only", "Both legs together", "Alternating arms": coach-facing wording. */
export function liveModeLabel(exercise: ExerciseId, mode: ArmMode) {
  const label = limbModeLabel(exercise, mode);
  if (mode === 'left' || mode === 'right') return `${label} only`;
  if (mode === 'alternating') return label.replace(' · per arm', '').replace(' · per leg', '');
  return label;
}

/**
 * The block the trainee's analyzer follows: the active plan block (as before), with the
 * coach's live choice laid over it. Without a plan block, a live choice becomes a block of the
 * current movement with its usual defaults; it has no id, so it never claims a plan step.
 */
export function effectiveLiveBlock(
  workout: Block[] | undefined,
  activeBlockId: string | null | undefined,
  exercise: ExerciseId,
  target: LiveTarget | null | undefined,
): Block | undefined {
  const base = activeBlockId
    ? workout?.find((b) => b.id === activeBlockId)
    : activeBlockId === undefined
      ? workout?.find((b) => b.exercise === exercise)
      : undefined;
  if (!target) return base;
  if (base)
    return {
      ...base,
      sets: target.sets ?? base.sets,
      reps: target.reps ?? base.reps,
      ...(target.armMode ? { armMode: target.armMode } : {}),
    };
  const defaults = defaultWorkoutConfig(exercise);
  return {
    exercise,
    sets: target.sets ?? defaults.sets,
    reps: target.reps ?? defaults.target,
    rest: defaults.rest,
    ...(target.armMode ? { armMode: target.armMode } : {}),
  };
}

/**
 * The stored value after a coach edit: the edit merged over the current choice, every field
 * checked, and null when nothing is left. `modeChanged` says whether the counting mode
 * changes, which starts a fresh count revision (a set's mode never changes mid-set).
 */
export function mergeLiveTarget(
  current: LiveTarget | null,
  edit: LiveTarget,
): { next: LiveTarget | null; modeChanged: boolean } {
  const merged = liveTargetSchema.parse({ ...(current ?? {}), ...edit });
  return {
    next: Object.keys(merged).length ? merged : null,
    modeChanged: edit.armMode !== undefined && edit.armMode !== current?.armMode,
  };
}
