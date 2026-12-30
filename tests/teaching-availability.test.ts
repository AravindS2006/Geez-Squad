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
const liveClass = {
  id: 'lc1',
  title: 'Online mobility',
  startsAt: new Date('2026-12-10T05:00:00.000Z'), // 10:30 am IST
  duration: 45,
};
function makeTx(physicalRows: (typeof studioClass)[] = [], onlineRows: (typeof liveClass)[] = []) {
  const studioFindMany = vi.fn().mockResolvedValue(physicalRows);
  const classFindMany = vi.fn().mockResolvedValue(onlineRows);
  const tx = {
    studioClass: { findMany: studioFindMany },
    classSession: { findMany: classFindMany },
  } as unknown as Prisma.TransactionClient;
  return { tx, studioFindMany, classFindMany };
}

describe('live session vs studio class availability', () => {
  it('names the studio class that blocks the host', async () => {
    const { tx } = makeTx([studioClass]);
    await expect(
      requirePhysicalClassAvailability(tx, 's', 'coach', '2026-12-10T04:00:00.000Z', 30),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/"Morning strength" at 10 Dec.*9:00\s?am \(60 min\)/i),
    });
  });

  it('allows a live session that starts when the studio class ends', async () => {
    const { tx } = makeTx([studioClass]);
    await expect(
      requirePhysicalClassAvailability(tx, 's', 'coach', '2026-12-10T04:30:00.000Z', 30),
    ).resolves.toBeUndefined();
  });

  it('blocks creating a live session that overlaps another scheduled or live session for the host', async () => {
    const { tx, classFindMany } = makeTx([], [liveClass]);
    await expect(
      requirePhysicalClassAvailability(tx, 's', 'coach', '2026-12-10T05:30:00.000Z', 30),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(
        /live session "Online mobility" at 10 Dec.*10:30\s?am \(45 min\)/i,
      ),
    });
    expect(classFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          studioId: 's',
          hostId: 'coach',
          status: { in: ['scheduled', 'live'] },
        }),
      }),
    );
  });

  it('allows a live session that ends right when another starts', async () => {
    const { tx } = makeTx([], [liveClass]);
    await expect(
      requirePhysicalClassAvailability(tx, 's', 'coach', '2026-12-10T04:15:00.000Z', 45),
    ).resolves.toBeUndefined();
  });

  it('excludes the session being edited so it does not collide with itself', async () => {
    const { tx, classFindMany } = makeTx([], []);
    await expect(
      requirePhysicalClassAvailability(tx, 's', 'coach', '2026-12-10T05:00:00.000Z', 45, {
        excludeClassId: 'lc1',
        ownerId: 'owner1',
      }),
    ).resolves.toBeUndefined();
    expect(classFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { not: 'lc1' },
          hostId: 'coach',
        }),
      }),
    );
  });

  it('matches legacy rows with hostId = null when checking the studio owner', async () => {
    const { tx, studioFindMany, classFindMany } = makeTx([], []);
    await expect(
      requirePhysicalClassAvailability(tx, 's', 'owner1', '2026-12-10T05:00:00.000Z', 45, {
        excludeClassId: 'lc1',
        ownerId: 'owner1',
      }),
    ).resolves.toBeUndefined();
    expect(studioFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ hostId: 'owner1' }, { hostId: null }],
        }),
      }),
    );
    expect(classFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { not: 'lc1' },
          OR: [{ hostId: 'owner1' }, { hostId: null }],
        }),
      }),
    );
  });
});
