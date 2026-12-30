import { describe, expect, it, vi } from 'vitest';
vi.mock('server-only', () => ({}));
import type { Prisma } from '@prisma/client';
import { MAX_REPEAT_WEEKS, weeklyOccurrences } from '../src/lib/studio-operations';
import { commandSchema } from '../src/lib/validation';
import {
  hostUnavailableDates,
  requireHostAvailability,
  requireHostNotOnLeave,
  UNAVAILABLE_STAFF_STATES,
} from '../src/lib/teaching-availability';

const baseCreateClass = {
  action: 'createClass' as const,
  title: 'Morning squad',
  startsAt: '2026-12-10T04:30:00.000Z', // 10:00 am IST
  duration: 45,
  capacity: 4,
  participantIds: ['trainee-1'],
};

function makeLeaveTx({
  email = 'Coach@Studio.test' as string | null,
  leaveDay = null as null | { date: string; status: string; staff: { name: string } },
  physicalRows = [] as { id: string; title: string; startsAt: Date; duration: number }[],
  onlineRows = [] as { id: string; title: string; startsAt: Date; duration: number }[],
} = {}) {
  const userFindUnique = vi.fn().mockResolvedValue(email === null ? null : { email });
  const staffDayFindFirst = vi.fn().mockResolvedValue(leaveDay);
  const studioFindMany = vi.fn().mockResolvedValue(physicalRows);
  const classFindMany = vi.fn().mockResolvedValue(onlineRows);
  const tx = {
    user: { findUnique: userFindUnique },
    staffDay: { findFirst: staffDayFindFirst },
    studioClass: { findMany: studioFindMany },
    classSession: { findMany: classFindMany },
  } as unknown as Prisma.TransactionClient;
  return { tx, userFindUnique, staffDayFindFirst, studioFindMany, classFindMany };
}

describe('createClass weekly recurrence validation', () => {
  it('accepts omitted repeatWeeks to preserve existing API callers', () => {
    const parsed = commandSchema.safeParse(baseCreateClass);
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.action === 'createClass') {
      expect(parsed.data.repeatWeeks).toBeUndefined();
    }
  });

  it('accepts 1 through MAX_REPEAT_WEEKS and rejects out-of-range or fractional values', () => {
    for (const repeatWeeks of [1, 4, MAX_REPEAT_WEEKS]) {
      expect(commandSchema.safeParse({ ...baseCreateClass, repeatWeeks }).success).toBe(true);
    }
    for (const repeatWeeks of [0, -1, 1.5, MAX_REPEAT_WEEKS + 1]) {
      expect(commandSchema.safeParse({ ...baseCreateClass, repeatWeeks }).success).toBe(false);
    }
  });

  it('generates weekly UTC instants 7 days apart for series creation', () => {
    const dates = weeklyOccurrences(baseCreateClass.startsAt, 4);
    expect(dates).toHaveLength(4);
    for (let i = 1; i < dates.length; i++) {
      expect(Date.parse(dates[i]) - Date.parse(dates[i - 1])).toBe(7 * 86400000);
    }
  });
});

describe('hostUnavailableDates (studio time IST)', () => {
  it('returns one day for a normal session or one ending exactly at midnight IST', () => {
    // 23:30 IST + 30 min ends at 23:59:59.999 IST of the same day.
    expect(hostUnavailableDates('2026-12-10T18:00:00.000Z', 30)).toEqual(['2026-12-10']);
    expect(hostUnavailableDates('2026-12-10T04:30:00.000Z', 45)).toEqual(['2026-12-10']);
  });

  it('returns both days when a session crosses midnight IST', () => {
    // 23:45 IST + 30 min crosses into 2026-12-11.
    expect(hostUnavailableDates('2026-12-10T18:15:00.000Z', 30)).toEqual([
      '2026-12-10',
      '2026-12-11',
    ]);
  });
});

describe('coach leave checks using existing StudioStaff / StaffDay data', () => {
  it('blocks a host marked On leave in the same studio and scopes query correctly', async () => {
    const { tx, staffDayFindFirst } = makeLeaveTx({
      leaveDay: { date: '2026-12-10', status: 'On leave', staff: { name: 'Riya Nair' } },
    });
    await expect(
      requireHostNotOnLeave(tx, 'studio-1', 'coach-1', '2026-12-10T04:30:00.000Z', 45),
    ).rejects.toMatchObject({
      status: 409,
      message:
        'This host (Riya Nair) is marked on leave on 2026-12-10. Choose another date or host.',
    });
    expect(staffDayFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          date: { in: ['2026-12-10'] },
          status: { in: [...UNAVAILABLE_STAFF_STATES] },
          staff: {
            studioId: 'studio-1',
            status: 'active',
            OR: [
              { receptionId: 'coach-1' },
              { email: { in: ['Coach@Studio.test', 'coach@studio.test'] } },
            ],
          },
        },
      }),
    );
  });

  it('blocks a host marked Absent and notes series rollback when series is true', async () => {
    const { tx } = makeLeaveTx({
      leaveDay: { date: '2026-12-17', status: 'Absent', staff: { name: 'Dev Rao' } },
    });
    await expect(
      requireHostNotOnLeave(tx, 'studio-1', 'coach-1', '2026-12-17T04:30:00.000Z', 30, {
        series: true,
      }),
    ).rejects.toMatchObject({
      status: 409,
      message:
        'This host (Dev Rao) is marked absent on 2026-12-17. Choose another date or host. No sessions in the series were saved.',
    });
  });

  it('queries only receptionId when the host user has no email', async () => {
    const { tx, staffDayFindFirst } = makeLeaveTx({ email: null });
    await expect(
      requireHostNotOnLeave(tx, 'studio-1', 'coach-1', '2026-12-10T04:30:00.000Z', 30),
    ).resolves.toBeUndefined();
    expect(staffDayFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          staff: expect.objectContaining({
            OR: [{ receptionId: 'coach-1' }],
          }),
        }),
      }),
    );
  });

  it('checks both dates for a session crossing midnight IST', async () => {
    const { tx, staffDayFindFirst } = makeLeaveTx({
      leaveDay: { date: '2026-12-11', status: 'On leave', staff: { name: 'Riya Nair' } },
    });
    await expect(
      requireHostNotOnLeave(tx, 'studio-1', 'coach-1', '2026-12-10T18:15:00.000Z', 30),
    ).rejects.toMatchObject({ status: 409 });
    expect(staffDayFindFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          date: { in: ['2026-12-10', '2026-12-11'] },
        }),
      }),
    );
  });
});

describe('requireHostAvailability', () => {
  it('fails fast on leave without running class overlap queries', async () => {
    const { tx, studioFindMany, classFindMany } = makeLeaveTx({
      leaveDay: { date: '2026-12-10', status: 'On leave', staff: { name: 'Riya Nair' } },
    });
    await expect(
      requireHostAvailability(tx, 'studio-1', 'coach-1', '2026-12-10T04:30:00.000Z', 45),
    ).rejects.toMatchObject({ status: 409 });
    expect(studioFindMany).not.toHaveBeenCalled();
    expect(classFindMany).not.toHaveBeenCalled();
  });

  it('includes rollback copy for overlapping studio class or live session in a series', async () => {
    const studioClash = makeLeaveTx({
      physicalRows: [
        {
          id: 'sc1',
          title: 'Morning strength',
          startsAt: new Date('2026-12-10T04:00:00.000Z'),
          duration: 60,
        },
      ],
    });
    await expect(
      requireHostAvailability(
        studioClash.tx,
        'studio-1',
        'coach-1',
        '2026-12-10T04:30:00.000Z',
        30,
        {
          series: true,
        },
      ),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('No sessions in the series were saved.'),
    });

    const liveClash = makeLeaveTx({
      onlineRows: [
        {
          id: 'lc1',
          title: 'Online mobility',
          startsAt: new Date('2026-12-10T04:15:00.000Z'),
          duration: 45,
        },
      ],
    });
    await expect(
      requireHostAvailability(liveClash.tx, 'studio-1', 'coach-1', '2026-12-10T04:30:00.000Z', 30, {
        series: true,
      }),
    ).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining('No sessions in the series were saved.'),
    });
  });

  it('passes excludeClassId and ownerId when editing an individual occurrence', async () => {
    const { tx, classFindMany } = makeLeaveTx();
    await expect(
      requireHostAvailability(tx, 'studio-1', 'owner-1', '2026-12-10T04:30:00.000Z', 30, {
        excludeClassId: 'lc-edit',
        ownerId: 'owner-1',
      }),
    ).resolves.toBeUndefined();
    expect(classFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { not: 'lc-edit' },
          OR: [{ hostId: 'owner-1' }, { hostId: null }],
        }),
      }),
    );
  });
});
