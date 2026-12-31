import { it, expect } from 'vitest';
import { healthFile, healthChange } from '../src/lib/health-import';
const day = { date: '2026-12-01', steps: 0 };
const parse = (...days: unknown[]) =>
  healthFile.safeParse({ source: 'Health Connect', version: 1, days });
it('keeps recorded zero and absent sleep distinct', () => {
  expect(parse(day).data?.days).toEqual([day]);
});
it('rejects duplicate dates and unrequested fields', () => {
  expect(parse(day, day).success).toBe(false);
  for (const bad of [
    { steps: -1 },
    { date: '2026-02-30' },
    { sleepMinutes: 1441 },
    { email: 'private' },
    { steps: undefined },
  ])
    expect(parse({ ...day, ...bad }).success).toBe(false);
});

it('binds phone connections to the session owner', () => {
  for (const action of ['connect', 'shortcut', 'disconnect']) {
    expect(healthChange.safeParse({ action }).success).toBe(true);
    expect(healthChange.safeParse({ action, userId: 'other' }).success).toBe(false);
  }
});
