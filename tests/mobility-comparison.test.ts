import { expect, test } from 'vitest';
import { compareMobility } from '@/lib/mobility-comparison';
const first = {
  assessedOn: '2026-01-01',
  total: 50,
  scores: { deepSquat: 1, toeTouch: 2, shoulderReach: 2, hipSwitch: 1, ankleWall: 1, thoracic: 2 },
};
const latest = {
  assessedOn: '2026-01-02',
  total: 50,
  scores: { ...first.scores, deepSquat: 3, toeTouch: 0 },
};
const invalid = { ...first, scores: null };

test('no comparison without valid screens', () => {
  expect(compareMobility([])).toBeNull();
  expect(compareMobility([invalid])).toBeNull();
});
test('a baseline has no invented change and still flags pain', () => {
  const result = compareMobility([latest, invalid]);
  expect(result?.movements.map((row) => row.change)).toEqual(Array(6).fill(null));
  expect(result?.painful.map((row) => row.name)).toEqual(['Toe touch']);
});
test('equal totals can hide different movements, including pain', () => {
  const result = compareMobility([latest, invalid, first, latest]);
  expect(result?.movements.map((row) => row.change)).toEqual([2, -2, 0, 0, 0, 0]);
  expect(result?.movements[0].description).toBe('Full depth, heels down');
  expect(result?.painful[0].description).toBe('Pain');
});
test('same-day retests respect creation order and only flag current pain', () => {
  const result = compareMobility([{ ...first, assessedOn: latest.assessedOn }, latest]);
  expect(result?.painful).toEqual([]);
  expect(result?.movements[1].before).toBe(0);
});
