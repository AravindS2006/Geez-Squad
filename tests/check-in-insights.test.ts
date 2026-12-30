import { describe, expect, it } from 'vitest';
import {
  computeCheckInInsights,
  computeDayCohortMetrics,
  countAnsweredOptional,
  dedupeLatestPerStudioDay,
  filterAndSortRegisterRows,
  filterAuthorizedCheckIns,
  findRecurringPatterns,
  formatSignedDelta,
  isLateCaffeineTime,
} from '../src/lib/check-in-insights';
import { emptyJournal } from '../src/lib/daily-check-in';
import type { RegisterRow } from '../src/lib/check-in-register';
import type { CheckInView } from '../src/lib/types';

// 2026-11-26 12:00 IST (06:30 UTC).
const now = new Date('2026-11-26T06:30:00.000Z');

function makeEntry(
  userId: string,
  createdAt: string,
  patch: Partial<CheckInView> = {},
): CheckInView {
  return {
    id: `${userId}-${createdAt}`,
    userId,
    userName: userId,
    energy: 3,
    soreness: 1,
    effort: null,
    sleepHours: null,
    bodyweightKg: null,
    note: '',
    journal: null,
    createdAt,
    ...patch,
  };
}

describe('filterAuthorizedCheckIns', () => {
  it('excludes unallowed users, invalid dates, and entries prior to coach assignment', () => {
    const rows = [
      makeEntry('a', '2026-11-20T04:00:00Z'),
      makeEntry('a', '2026-11-22T04:00:00Z'),
      makeEntry('b', '2026-11-25T04:00:00Z'),
      makeEntry('a', 'not-a-date'),
    ];
    const filtered = filterAuthorizedCheckIns(rows, {
      allowedUserIds: ['a'],
      assignedSinceByUserId: { a: '2026-11-21T00:00:00Z' },
    });
    expect(filtered.map((item) => item.id)).toEqual(['a-2026-11-22T04:00:00Z']);
  });
});

describe('dedupeLatestPerStudioDay', () => {
  it('keeps the newest entry per user per India studio day', () => {
    const rows = [
      makeEntry('u1', '2026-11-25T18:29:00Z', { energy: 1 }), // Nov 25 23:59 IST
      makeEntry('u1', '2026-11-25T19:00:00Z', { energy: 2 }), // Nov 26 00:30 IST
      makeEntry('u1', '2026-11-26T03:00:00Z', { energy: 5 }), // Nov 26 08:30 IST
    ];
    const deduped = dedupeLatestPerStudioDay(rows);
    expect(deduped.map((entry) => entry.energy)).toEqual([5, 1]);
  });
});

describe('computeCheckInInsights', () => {
  it('returns unknowns without NaN for empty input', () => {
    const insights = computeCheckInInsights([], { days: 7, now });
    expect(insights.totalCheckIns).toBe(0);
    expect(insights.activeDays).toBe(0);
    expect(insights.energy.average).toBeNull();
    expect(insights.sleepHours.average).toBeNull();
    expect(insights.deltas.energy.value).toBeNull();
    expect(insights.bodyweight.changeKg).toBeNull();
    expect(insights.sleepEnergyPairing).toBeNull();
    expect(insights.daily).toHaveLength(7);
    expect(insights.lifestyle.every((item) => item.ratePct === null)).toBe(true);
    expect(insights.truncated).toBe(false);
  });

  it('computes averages, deltas, bodyweight change, lifestyle rates and sleep pairing accurately', () => {
    const entries: CheckInView[] = [
      // Prior 7-day window: 2026-11-13 .. 2026-11-19
      makeEntry('u1', '2026-11-15T04:00:00Z', { energy: 2, soreness: 3, sleepHours: 6 }),
      makeEntry('u1', '2026-11-18T04:00:00Z', { energy: 3, soreness: 4, sleepHours: 6.5 }),
      // Current 7-day window: 2026-11-20 .. 2026-11-26
      makeEntry('u1', '2026-11-20T04:00:00Z', {
        energy: 2,
        soreness: 4,
        sleepHours: 6,
        effort: 7,
        bodyweightKg: 72.4,
        journal: {
          ...emptyJournal,
          sunlight: true,
          sunlightMinutes: 20,
          stress: true,
          alcohol: false,
          caffeine: true,
          caffeineServings: 2,
          caffeineLastAt: '16:30',
          hydrated: false,
        },
      }),
      makeEntry('u1', '2026-11-22T04:00:00Z', {
        energy: 3,
        soreness: 2,
        sleepHours: 6.5,
        bodyweightKg: 72.0,
        journal: {
          ...emptyJournal,
          sunlight: null, // skipped: excluded from sunlight denominator
          stress: false,
          alcohol: null,
          caffeine: true,
          caffeineServings: 1,
          caffeineLastAt: '11:00',
          hydrated: true,
        },
      }),
      makeEntry('u1', '2026-11-24T04:00:00Z', {
        energy: 4,
        soreness: 1,
        sleepHours: 7.5,
        effort: 8,
        journal: {
          ...emptyJournal,
          sunlight: false,
          hydrated: true,
        },
      }),
      makeEntry('u1', '2026-11-26T04:00:00Z', {
        energy: 5,
        soreness: 0,
        sleepHours: 8,
        bodyweightKg: 71.8,
        journal: {
          ...emptyJournal,
          sunlight: true,
          sunlightMinutes: 10,
          stress: false,
          alcohol: true,
          alcoholDrinks: 2,
          hydrated: true,
        },
      }),
    ];

    const insights = computeCheckInInsights(entries, { days: 7, now });
    expect(insights.windowStart).toBe('2026-11-20');
    expect(insights.windowEnd).toBe('2026-11-26');
    expect(insights.totalCheckIns).toBe(4);
    expect(insights.previousCheckIns).toBe(2);
    expect(insights.checkedInToday).toBe(true);
    expect(insights.energy.average).toBe(3.5);
    expect(insights.soreness.average).toBe(1.8);
    expect(insights.sleepHours.average).toBe(7);
    expect(insights.effort).toMatchObject({ average: 7.5, count: 2, total: 4 });
    expect(insights.deltas.energy.value).toBe(1); // 3.5 - 2.5
    expect(insights.deltas.soreness.value).toBe(-1.7); // 1.8 - 3.5
    expect(insights.bodyweight).toEqual({
      earliestKg: 72.4,
      latestKg: 71.8,
      changeKg: -0.6,
      count: 3,
    });

    const sunlight = insights.lifestyle.find((item) => item.id === 'sunlight')!;
    expect(sunlight).toMatchObject({
      yesCount: 2,
      noCount: 1,
      answered: 3,
      skipped: 1,
      ratePct: 67,
      detail: 'Avg 15 min on yes days',
    });

    const caffeine = insights.lifestyle.find((item) => item.id === 'caffeine')!;
    expect(caffeine.detail).toBe('1 of 2 timed logs at/after 15:00');

    const alcohol = insights.lifestyle.find((item) => item.id === 'alcohol')!;
    expect(alcohol).toMatchObject({
      yesCount: 1,
      noCount: 1,
      answered: 2,
      skipped: 2,
      ratePct: 50,
      detail: 'Avg 2 drinks on yes days',
    });

    expect(insights.sleepEnergyPairing).toEqual({
      thresholdHours: 7,
      lowSleepEnergy: 2.5,
      lowSleepCount: 2,
      highSleepEnergy: 4.5,
      highSleepCount: 2,
    });
  });

  it('suppresses deltas and sleep pairing when sample counts are too small', () => {
    const entries = [
      makeEntry('u1', '2026-11-18T04:00:00Z', { energy: 1, sleepHours: 5 }),
      makeEntry('u1', '2026-11-24T04:00:00Z', { energy: 5, sleepHours: 8 }),
      makeEntry('u1', '2026-11-25T04:00:00Z', { energy: 4, sleepHours: 7.5 }),
    ];
    const insights = computeCheckInInsights(entries, { days: 7, now });
    expect(insights.deltas.energy.value).toBeNull();
    expect(insights.sleepEnergyPairing).toBeNull();
  });

  it('flags truncation when the input reaches the loaded cap', () => {
    const entries = Array.from({ length: 100 }, (_, i) =>
      makeEntry(`u${i}`, '2026-11-26T04:00:00Z'),
    );
    expect(computeCheckInInsights(entries, { days: 7, now }).truncated).toBe(true);
  });
});

describe('findRecurringPatterns', () => {
  it('detects recurring self-reported signals and energy dips, ignoring unassigned trainees', () => {
    const trainees = [
      { id: 'anu', name: 'Anu' },
      { id: 'bala', name: 'Bala' },
      { id: 'chitra', name: 'Chitra' },
    ];
    const entries = [
      // Anu: recurring stress (2 of 2) + not flagged before
      makeEntry('anu', '2026-11-24T04:00:00Z', {
        journal: { ...emptyJournal, stress: true },
      }),
      makeEntry('anu', '2026-11-25T04:00:00Z', {
        journal: { ...emptyJournal, stress: true },
      }),
      // Bala: single stress log should not qualify as recurring
      makeEntry('bala', '2026-11-25T04:00:00Z', {
        journal: { ...emptyJournal, stress: true },
      }),
      // Chitra: energy dropped from 4.5 -> 2.5 (-2.0) and low energy twice
      makeEntry('chitra', '2026-11-15T04:00:00Z', { energy: 4 }),
      makeEntry('chitra', '2026-11-17T04:00:00Z', { energy: 5 }),
      makeEntry('chitra', '2026-11-23T04:00:00Z', { energy: 2 }),
      makeEntry('chitra', '2026-11-25T04:00:00Z', { energy: 3 }),
      // Stranger: excluded even with repeated flags
      makeEntry('stranger', '2026-11-24T04:00:00Z', { energy: 1 }),
      makeEntry('stranger', '2026-11-25T04:00:00Z', { energy: 1 }),
    ];

    const patterns = findRecurringPatterns(entries, trainees, { days: 7, now });
    expect(patterns.map((item) => item.userId)).toEqual(['anu', 'chitra']);
    expect(patterns[0].recurringSignals).toEqual([{ signal: 'Stress', count: 2, total: 2 }]);
    expect(patterns[1].energyDrop).toBe(-2);
  });
});

describe('register helpers', () => {
  const rows: RegisterRow[] = [
    {
      userId: 'a',
      name: 'Anu',
      checkIns: [
        makeEntry('a', '2026-11-26T03:00:00Z', { energy: 4, soreness: 1, sleepHours: 7.5 }),
      ],
    },
    {
      userId: 'b',
      name: 'Bala',
      checkIns: [
        makeEntry('b', '2026-11-26T05:00:00Z', {
          energy: 2,
          soreness: 4,
          sleepHours: null,
          journal: { ...emptyJournal, stress: true },
        }),
      ],
    },
    {
      userId: 'c',
      name: 'Chitra',
      checkIns: [],
    },
  ];

  it('computes cohort metrics excluding missing and skipped sleep', () => {
    expect(computeDayCohortMetrics(rows)).toEqual({
      responseRatePct: 67,
      energy: { average: 3, count: 2, total: 2, min: 2, max: 4 },
      soreness: { average: 2.5, count: 2, total: 2, min: 1, max: 4 },
      sleepHours: { average: 7.5, count: 1, total: 2, min: 7.5, max: 7.5 },
    });
    expect(computeDayCohortMetrics([]).responseRatePct).toBeNull();
  });

  it('filters and sorts rows cleanly across every option', () => {
    expect(
      filterAndSortRegisterRows(rows, { query: 'bal', status: 'all', sort: 'name' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['b']);
    expect(
      filterAndSortRegisterRows(rows, { query: '', status: 'flagged', sort: 'name' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['b']);
    expect(
      filterAndSortRegisterRows(rows, { query: '', status: 'missing', sort: 'name' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['c']);
    expect(
      filterAndSortRegisterRows(rows, { query: '', status: 'all', sort: 'attention' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['b', 'a', 'c']);
    expect(
      filterAndSortRegisterRows(rows, { query: '', status: 'all', sort: 'lowestEnergy' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['b', 'a', 'c']);
    expect(
      filterAndSortRegisterRows(rows, { query: '', status: 'all', sort: 'highestSoreness' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['b', 'a', 'c']);
    expect(
      filterAndSortRegisterRows(rows, { query: '', status: 'all', sort: 'latest' }).map(
        (r) => r.userId,
      ),
    ).toEqual(['b', 'a', 'c']);
  });
});

describe('small formatting and progress helpers', () => {
  it('counts optional answers and formats signed deltas and late caffeine', () => {
    expect(
      countAnsweredOptional({
        sleepHours: 7,
        effort: null,
        journal: { ...emptyJournal, sunlight: true, stress: false },
      }),
    ).toEqual({ answered: 3, total: 7 });
    expect(formatSignedDelta(0.4, 'h')).toBe('+0.4h');
    expect(formatSignedDelta(-1.2)).toBe('−1.2');
    expect(formatSignedDelta(0)).toBe('0.0');
    expect(isLateCaffeineTime('14:45')).toBe(false);
    expect(isLateCaffeineTime('15:00')).toBe(true);
    expect(isLateCaffeineTime(null)).toBe(false);
  });
});
