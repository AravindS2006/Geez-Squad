import { it, expect } from 'vitest';
import { agendaStats, recordCommand, studioRange } from '../src/lib/coach-day';
it('uses studio midnight across month boundaries', () => {
  const range = studioRange('2028-02-29', 1);
  expect(range.gte.toISOString()).toBe('2028-02-28T18:30:00.000Z');
  expect(range.lt.toISOString()).toBe('2028-02-29T18:30:00.000Z');
});
it('requires genuine dates, titles and server-selected authors', () => {
  const task = {
    action: 'task',
    title: 'Review',
    notes: '',
    userId: 'abc',
    priority: 'high',
    dueOn: '2028-02-29',
  };
  expect(recordCommand.safeParse(task).success).toBe(true);
  for (const bad of [
    { title: ' ' },
    { dueOn: '2027-02-29' },
    { coachId: 'other' },
    { priority: 'invalid' },
  ])
    expect(recordCommand.safeParse({ ...task, ...bad }).success).toBe(false);
});
it('excludes private journals and distinguishes unstarted sessions from confirmed misses', () => {
  const session = {
    id: 'a',
    title: 'Class',
    startsAt: '2026-04-01T10:00:00Z',
    duration: 60,
    participants: [],
    plan: null,
  };
  const stats = Object.fromEntries(
    agendaStats(
      {
        today: '2026-04-01',
        records: [],
        clients: [
          { memberId: 'member', id: 'a', name: 'A', goal: '', plan: null, nutrition: 'private' },
        ],
        sessions: ['scheduled', 'completed', 'live'].map((status) => ({ ...session, status })),
      },
      Date.parse('2026-04-01T11:00:00Z'),
    ),
  );
  expect(stats['Shared journals without plan']).toBe(0);
  expect(stats['Unstarted past end']).toBe(1);
  expect(stats.Completed).toBe(1);
});
it('validates optional workout cues and target effort without changing older plans', async () => {
  const { commandSchema } = await import('../src/lib/validation');
  const plan = {
    action: 'savePlan',
    name: 'Leg day',
    description: '',
    blocks: [{ exercise: 'squat', sets: 2, reps: 8, rest: 60 }],
  };
  expect(commandSchema.safeParse(plan).success).toBe(true);
  const update = (targetRpe: number) =>
    commandSchema.safeParse({
      ...plan,
      blocks: [{ ...plan.blocks[0], cue: 'Smooth tempo', targetRpe }],
    });
  expect(update(6).success).toBe(true);
  expect(update(11).success).toBe(false);
});
