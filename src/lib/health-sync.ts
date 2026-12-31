import 'server-only';
import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { HealthFile } from './health-import';
import { ApiError } from './security';

export function issueSecret() {
  return randomBytes(32).toString('base64url');
}
export function digestSecret(secret: string) {
  return createHash('sha256').update(secret).digest('hex');
}

export async function importDays(
  tx: Prisma.TransactionClient,
  userId: string,
  file: HealthFile,
  automatic = false,
) {
  const clear = { sharedCoachId: null, assignedAt: null, assignmentId: null };
  const { source, days } = file;
  const now = new Date();
  for (const day of days) {
    if (Date.parse(day.date) > now.getTime() + 14 * 3600000)
      throw new ApiError(400, 'Check the dates in your file.');
    const values = {
      steps: null,
      sleepMinutes: null,
      activeKcal: null,
      ...day,
      ...clear,
      importedAt: now,
    };
    // An automatic retry must not invalidate an unchanged record's sharing grant.
    if (automatic) {
      const previous = await tx.healthDay.findUnique({
        where: { userId_source_date: { userId, source, date: day.date } },
      });
      if (
        previous &&
        previous.steps === values.steps &&
        previous.sleepMinutes === values.sleepMinutes &&
        previous.activeKcal === values.activeKcal
      )
        continue;
    }
    // New IDs prevent an old preview in another tab from sharing replacement data.
    await tx.healthDay.deleteMany({ where: { userId, source, date: day.date } });
    await tx.healthDay.create({ data: { userId, source, ...values } });
  }
}
