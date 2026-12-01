import { z } from 'zod';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { workoutVisibility } from '@/lib/workout-history';
import { managesClassSets } from '@/lib/class-set-access';
import { requireUser, readJson, safeError, rateLimit, ApiError } from '@/lib/security';
import { measurementData } from '@/lib/measurement-contract';
import { usesHoldTime } from '@/lib/exercise-library';
import { loggedRoute } from '@/lib/request-log';
import { maxPlausibleReps } from '@/lib/validation';
const schema = z
  .object({
    clientId: z.uuid(),
    setId: z.string().min(1).max(100),
    reps: z.number().int().min(0).max(500),
    holdMs: z.number().int().min(0).max(7200000),
    reason: z.string().trim().min(5).max(400),
  })
  .strict();
const listSchema = z.object({
  classId: z.string().min(1).max(100),
  userId: z.string().min(1).max(100),
});
function isUniqueConflict(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

/**
 * The sets one trainee saved in one class, with the latest correction, for the coach's
 * "fix the count" panel. Only the class's host coach or a studio admin; anyone else gets 404.
 */
async function handleGET(request: Request) {
  try {
    const user = await requireUser();
    const params = new URL(request.url).searchParams;
    const { classId, userId } = listSchema.parse({
      classId: params.get('classId'),
      userId: params.get('userId'),
    });
    const sets = await db.$transaction(async (tx) => {
      if (!(await managesClassSets(tx, user.id, classId, userId)))
        throw new ApiError(404, 'These sets are not available.');
      return tx.workoutSet.findMany({
        where: { classId, userId },
        include: { corrections: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 } },
        orderBy: { startedAt: 'asc' },
        take: 100,
      });
    });
    return NextResponse.json(
      {
        sets: sets.map((set) => {
          const m = measurementData(set.measurement);
          const latest = set.corrections[0];
          return {
            id: set.id,
            exercise: set.exercise,
            blockId: m.blockId ?? null,
            setNumber: set.setNumber,
            target: set.target,
            reps: set.reps,
            holdMs: set.holdMs,
            activeMs: set.activeMs,
            seconds: m.targetUnit === 'seconds' || usesHoldTime(set.exercise),
            source: m.measurementSource ?? 'automatic',
            correction: latest ? { reps: latest.reps, holdMs: latest.holdMs } : null,
            startedAt: set.startedAt.toISOString(),
          };
        }),
      },
      { headers: { 'Cache-Control': 'private, no-store' } },
    );
  } catch (error) {
    return safeError(error);
  }
}

async function handlePOST(request: Request) {
  try {
    const user = await requireUser();
    const data = schema.parse(await readJson(request));
    await rateLimit(user.id, 'workout-corrections', 20);
    // The trainee, their primary coach or an admin (history visibility), or the coach who ran
    // the class the set belongs to.
    let set = await db.workoutSet.findFirst({
      where: { AND: [{ id: data.setId }, await workoutVisibility(user.id)] },
    });
    if (!set) {
      const candidate = await db.workoutSet.findUnique({ where: { id: data.setId } });
      if (
        candidate?.classId &&
        (await db.$transaction((tx) =>
          managesClassSets(tx, user.id, candidate.classId!, candidate.userId),
        ))
      )
        set = candidate;
    }
    if (!set) throw new ApiError(404, 'This workout is not available.');
    const metadata = measurementData(set.measurement);
    const hold = metadata.targetUnit === 'seconds' || usesHoldTime(set.exercise);
    if (
      (hold && data.reps !== 0) ||
      (!hold && data.holdMs !== 0) ||
      data.holdMs > set.activeMs ||
      data.reps > maxPlausibleReps(set.activeMs)
    )
      throw new ApiError(400, 'Use the exercise target unit and observed activity duration.');
    const replay = async () => {
      const existing = await db.workoutCorrection.findUnique({ where: { id: data.clientId } });
      if (existing && (existing.setId !== set.id || existing.actorId !== user.id))
        throw new ApiError(409, 'Correction identity already used.');
      return existing;
    };
    const correction =
      (await replay()) ??
      (await db
        .$transaction(async (tx) => {
          const row = await tx.workoutCorrection.create({
            data: {
              id: data.clientId,
              setId: set.id,
              actorId: user.id,
              reps: data.reps,
              holdMs: data.holdMs,
              reason: data.reason,
            },
          });
          await tx.auditEvent.create({
            data: { actorId: user.id, action: 'workout.corrected', targetId: set.id },
          });
          return row;
        })
        .catch(async (error: unknown) => {
          // A concurrent retry with the same client identity won the insert.
          if (isUniqueConflict(error)) {
            const winner = await replay();
            if (winner) return winner;
          }
          throw error;
        }));
    return NextResponse.json({ correction });
  } catch (error) {
    return safeError(error);
  }
}
export const GET = loggedRoute('/api/workout-sets/corrections', handleGET);
export const POST = loggedRoute('/api/workout-sets/corrections', handlePOST);
