import { describe, expect, it } from 'vitest';
import {
  activeStreak,
  calendarDays,
  floorTotals,
  mobilityBand,
  mobilityFocus,
  mobilityScore,
  studioDay,
  studioFloorCommandSchema,
} from '@/lib/studio-floor';
import { studioCheckInCode } from '@/lib/studio-check-in';

const scores = {
  deepSquat: 3,
  toeTouch: 3,
  shoulderReach: 3,
  hipSwitch: 3,
  ankleWall: 3,
  thoracic: 3,
};

describe('Geez mobility screen', () => {
  it('scores six 0–3 tests as a percentage with bands', () => {
    expect(mobilityScore(scores)).toBe(100);
    expect(mobilityScore({ ...scores, deepSquat: 0, toeTouch: 0, shoulderReach: 0 })).toBe(50);
    expect(mobilityBand(100).label).toBe('Elite');
    expect(mobilityBand(70).label).toBe('Mobile');
    expect(mobilityBand(45).label).toBe('Developing');
    expect(mobilityBand(20).label).toBe('Restricted');
  });
  it('suggests the weakest areas first and nothing when everything is full', () => {
    expect(mobilityFocus({ ...scores, ankleWall: 1, thoracic: 2 }).map((test) => test.id)).toEqual([
      'ankleWall',
      'thoracic',
    ]);
    expect(mobilityFocus(scores)).toEqual([]);
  });
  it('rejects out-of-range or missing scores', () => {
    const base = { action: 'assess', memberId: 'm1', assessedOn: '2026-11-30', scores };
    expect(studioFloorCommandSchema.parse(base).action).toBe('assess');
    expect(() =>
      studioFloorCommandSchema.parse({ ...base, scores: { ...scores, toeTouch: 4 } }),
    ).toThrow();
    const { thoracic: _omit, ...missing } = scores;
    expect(() => studioFloorCommandSchema.parse({ ...base, scores: missing })).toThrow();
  });
});

describe('floor sessions', () => {
  it('needs a client id so retries update one session', () => {
    const session = {
      action: 'session',
      memberId: 'm1',
      date: '2026-11-30',
      startedAt: '2026-11-30T04:00:00.000Z',
      exercises: [{ exercise: 'squat', name: 'Squat', sets: [{ reps: 10, loadKg: 40 }] }],
    };
    expect(() => studioFloorCommandSchema.parse(session)).toThrow();
    const parsed = studioFloorCommandSchema.parse({ ...session, id: 'floor-abc12345' });
    expect(parsed.action === 'session' && parsed.exercises[0].sets[0].seconds).toBeNull();
    expect(() =>
      studioFloorCommandSchema.parse({
        ...session,
        id: 'floor-abc12345',
        exercises: [{ exercise: 'squat', name: 'Squat', sets: [] }],
      }),
    ).toThrow();
  });
  it('totals sets, reps and volume', () => {
    expect(
      floorTotals([
        {
          exercise: 'squat',
          name: 'Squat',
          sets: [
            { reps: 10, loadKg: 40, seconds: null },
            { reps: 8, loadKg: 45, seconds: null },
          ],
        },
        { exercise: 'plank', name: 'Plank', sets: [{ reps: 0, loadKg: null, seconds: 45 }] },
      ]),
    ).toEqual({ sets: 3, reps: 18, volume: 760 });
  });
});

describe('front-desk check-in code', () => {
  it('is four digits, stable for a studio day and different per studio and day', () => {
    const code = studioCheckInCode('secret', 'studio-a', '2026-11-30');
    expect(code).toMatch(/^\d{4}$/);
    expect(studioCheckInCode('secret', 'studio-a', '2026-11-30')).toBe(code);
    const others = [
      studioCheckInCode('secret', 'studio-b', '2026-11-30'),
      studioCheckInCode('secret', 'studio-a', '2026-12-01'),
      studioCheckInCode('other-secret', 'studio-a', '2026-11-30'),
    ];
    expect(others.filter((value) => value === code).length).toBeLessThan(2);
  });
  it('uses the studio’s (IST) day', () => {
    expect(studioDay(new Date('2026-11-30T18:29:00Z'))).toBe('2026-11-30');
    expect(studioDay(new Date('2026-11-30T18:31:00Z'))).toBe('2026-12-01');
  });
});

describe('calendar and streaks', () => {
  it('merges activity per day, newest first, ignoring malformed dates', () => {
    expect(
      calendarDays([
        { date: '2026-11-29', kind: 'visit' },
        { date: '2026-11-30', kind: 'workout' },
        { date: '2026-11-29', kind: 'session' },
        { date: '2026-11-29', kind: 'visit' },
        { date: 'nope', kind: 'visit' },
      ]),
    ).toEqual([
      { date: '2026-11-30', kinds: ['workout'] },
      { date: '2026-11-29', kinds: ['visit', 'session'] },
    ]);
  });
  it('counts consecutive days ending today or yesterday', () => {
    const days = ['2026-11-28', '2026-11-29', '2026-11-27', '2026-11-24'];
    expect(activeStreak(days, '2026-11-29')).toBe(3);
    expect(activeStreak(days, '2026-11-30')).toBe(3);
    expect(activeStreak(days, '2026-12-01')).toBe(0);
  });
});
