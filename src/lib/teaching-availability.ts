import 'server-only';
import type { Prisma } from '@prisma/client';
import { classOverlap } from './studio-operations';
import { ApiError } from './security';
export async function requirePhysicalClassAvailability(
  tx: Prisma.TransactionClient,
  studioId: string,
  hostId: string,
  startsAt: string,
  duration: number,
) {
  const candidates = await tx.studioClass.findMany({
    where: {
      studioId,
      hostId,
      status: 'scheduled',
      startsAt: {
        gt: new Date(Date.parse(startsAt) - 240 * 60000),
        lt: new Date(Date.parse(startsAt) + duration * 60000),
      },
    },
  });
  const clash = candidates.find((item) => classOverlap({ startsAt, duration }, item));
  // Name the studio class, so the coach can see why: its host (not the free-text trainer
  // name) is the person whose calendar it blocks.
  if (clash)
    throw new ApiError(
      409,
      `This host is already hosting the studio class "${clash.title}" at ${studioTimeLabel(clash.startsAt)} (${clash.duration} min). Choose another time or host, or change that class's host in Studio schedule.`,
    );
}

function studioTimeLabel(value: Date) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  }).format(value);
}
