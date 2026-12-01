import 'server-only';
import type { Prisma } from '@prisma/client';
import { sessionEnergy } from './coach-logbook';
import { estimateCalories } from './session-report';
import { floorExerciseSchema } from './studio-floor';
import { toReportSet } from './report-server';

const studioDayOf = (at: Date) => new Date(at.getTime() + 330 * 60_000).toISOString().slice(0, 10);

/**
 * Estimated calories burned in training per studio day (IST) from `from` to `to`: coach
 * logbook sessions (every studio the person belongs to) plus saved workout sets. The caller
 * has already authorized reading this person's journal. Estimates, never measurements.
 */
export async function loadBurned(
  tx: Prisma.TransactionClient,
  userId: string,
  from: string,
  to: string,
): Promise<Record<string, number>> {
  const start = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(`${to}T23:59:59.999+05:30`);
  const [members, checkIn, sets] = await Promise.all([
    tx.studioMember.findMany({ where: { userId }, select: { id: true } }),
    tx.checkIn.findFirst({
      where: { userId, bodyweightKg: { not: null } },
      orderBy: { createdAt: 'desc' },
      select: { bodyweightKg: true },
    }),
    tx.workoutSet.findMany({
      where: { userId, startedAt: { gte: start, lte: end } },
      include: { corrections: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 } },
      take: 1000,
    }),
  ]);
  const sessions = members.length
    ? await tx.studioSession.findMany({
        where: { memberId: { in: members.map((m) => m.id) }, date: { gte: from, lte: to } },
        select: { date: true, startedAt: true, endedAt: true, bodyweightKg: true, exercises: true },
        take: 200,
      })
    : [];
  const weight = checkIn?.bodyweightKg ?? null;
  const burned: Record<string, number> = {};
  const add = (day: string, kcal: number) => {
    if (kcal > 0) burned[day] = (burned[day] ?? 0) + kcal;
  };
  for (const row of sessions) {
    const exercises = Array.isArray(row.exercises)
      ? row.exercises.flatMap((item) => {
          const parsed = floorExerciseSchema.safeParse(item);
          return parsed.success ? [parsed.data] : [];
        })
      : [];
    add(
      row.date,
      sessionEnergy({
        exercises,
        minutes: row.endedAt ? (row.endedAt.getTime() - row.startedAt.getTime()) / 60000 : null,
        weightKg: row.bodyweightKg ?? weight,
      }).kcal,
    );
  }
  const byDay = new Map<string, typeof sets>();
  for (const set of sets) {
    const day = studioDayOf(set.startedAt);
    byDay.set(day, [...(byDay.get(day) ?? []), set]);
  }
  for (const [day, rows] of byDay) add(day, estimateCalories(rows.map(toReportSet), weight).kcal);
  return burned;
}
