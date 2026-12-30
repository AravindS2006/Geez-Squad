import { z } from 'zod';
import type { ExerciseDefinition } from './exercise-library';
import type { Block, ExerciseId } from './types';

export type PlanVersionView = {
  id: string;
  planId: string;
  name: string;
  blocks: Block[];
  assignedAt: string;
  assignedByName: string;
  current: boolean;
};

export type PlanHistoryResponse = {
  versions: PlanVersionView[];
  customExercises: ExerciseDefinition[];
  nextCursor: string | null;
};

export const planHistoryQuerySchema = z.object({
  userId: z.string().min(1).max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).max(300).optional(),
});

export function encodePlanHistoryCursor(row: { id: string; assignedAt: Date }): string {
  return Buffer.from(
    JSON.stringify({ id: row.id, at: row.assignedAt.toISOString() }),
    'utf8',
  ).toString('base64url');
}

export function decodePlanHistoryCursor(raw: string | undefined): { id: string; at: Date } | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    const { id, at } = parsed as { id?: unknown; at?: unknown };
    if (typeof id !== 'string' || id.length === 0 || id.length > 100) return null;
    if (typeof at !== 'string' || Number.isNaN(Date.parse(at))) return null;
    const date = new Date(at);
    if (date.toISOString() !== at) return null;
    return { id, at: date };
  } catch {
    return null;
  }
}

const ARM_MODES = new Set(['left', 'right', 'both', 'alternating']);
const LOAD_BASES = new Set(['per-hand', 'total']);
const TARGET_UNITS = new Set(['reps', 'seconds']);

/** Defensively reads frozen JSON blocks without failing on legacy or partial rows. */
export function parsePlanVersionBlocks(raw: unknown): Block[] {
  if (!Array.isArray(raw)) return [];
  const blocks: Block[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const candidate = item as Record<string, unknown>;
    if (typeof candidate.exercise !== 'string' || candidate.exercise.length === 0) continue;
    if (
      typeof candidate.sets !== 'number' ||
      !Number.isInteger(candidate.sets) ||
      candidate.sets < 1
    )
      continue;
    if (
      typeof candidate.reps !== 'number' ||
      !Number.isInteger(candidate.reps) ||
      candidate.reps < 1
    )
      continue;
    if (
      typeof candidate.rest !== 'number' ||
      !Number.isInteger(candidate.rest) ||
      candidate.rest < 0
    )
      continue;
    const block: Block = {
      exercise: candidate.exercise as ExerciseId,
      sets: candidate.sets,
      reps: candidate.reps,
      rest: candidate.rest,
    };
    if (typeof candidate.id === 'string' && candidate.id.length > 0 && candidate.id.length <= 100)
      block.id = candidate.id;
    if (
      typeof candidate.loadKg === 'number' &&
      Number.isFinite(candidate.loadKg) &&
      candidate.loadKg >= 0
    )
      block.loadKg = candidate.loadKg;
    if (typeof candidate.loadBasis === 'string' && LOAD_BASES.has(candidate.loadBasis))
      block.loadBasis = candidate.loadBasis as Block['loadBasis'];
    if (typeof candidate.armMode === 'string' && ARM_MODES.has(candidate.armMode))
      block.armMode = candidate.armMode as Block['armMode'];
    if (typeof candidate.targetUnit === 'string' && TARGET_UNITS.has(candidate.targetUnit))
      block.targetUnit = candidate.targetUnit as Block['targetUnit'];
    blocks.push(block);
  }
  return blocks;
}

export function planVersionView(
  row: {
    id: string;
    planId: string;
    name: string;
    blocks: unknown;
    assignedAt: Date;
    assignedById: string;
  },
  names: ReadonlyMap<string, string>,
  current: boolean,
): PlanVersionView {
  return {
    id: row.id,
    planId: row.planId,
    name: row.name,
    blocks: parsePlanVersionBlocks(row.blocks),
    assignedAt: row.assignedAt.toISOString(),
    assignedByName: names.get(row.assignedById) ?? 'Former coach',
    current,
  };
}

export function referencedCustomExerciseIds(versions: readonly PlanVersionView[]): Set<string> {
  const ids = new Set<string>();
  for (const version of versions) {
    for (const block of version.blocks) {
      if (block.exercise.startsWith('custom:')) ids.add(block.exercise);
    }
  }
  return ids;
}
