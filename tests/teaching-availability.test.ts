import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import type { Prisma } from '@prisma/client';
import { requirePhysicalClassAvailability } from '../src/lib/teaching-availability';

const studioClass = {
  id: 'sc1',
  title: 'Morning strength',
  startsAt: new Date('2026-12-10T03:30:00.000Z'), // 9:00 am IST
  duration: 60,
};
const tx = (rows: (typeof studioClass)[]) =>
  ({
    studioClass: { findMany: vi.fn().mockResolvedValue(rows) },
  }) as unknown as Prisma.TransactionClient;

describe('live session vs studio class availability', () => {
  it('names the studio class that blocks the host', async () => {
    await expect(
      requirePhysicalClassAvailability(
        tx([studioClass]),
        's',
        'coach',
        '2026-12-10T04:00:00.000Z',
        30,
      ),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/"Morning strength" at 10 Dec.*9:00\s?am \(60 min\)/i),
    });
  });

  it('allows a live session that starts when the studio class ends', async () => {
    await expect(
      requirePhysicalClassAvailability(
        tx([studioClass]),
        's',
        'coach',
        '2026-12-10T04:30:00.000Z',
        30,
      ),
    ).resolves.toBeUndefined();
  });
});
