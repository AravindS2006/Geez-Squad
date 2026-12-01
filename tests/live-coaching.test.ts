import { describe, expect, it } from 'vitest';
import {
  INTERVAL_PRESETS,
  QUICK_CUES,
  clampIntervalPlan,
  formatSeconds,
  matchingPreset,
  intervalState,
  phaseCue,
} from '@/lib/live-coaching';

const tabata = INTERVAL_PRESETS.find((preset) => preset.id === 'tabata')!;
const emom = INTERVAL_PRESETS.find((preset) => preset.id === 'emom')!;

describe('interval timer', () => {
  it('walks through work and rest, without a trailing rest', () => {
    expect(intervalState(tabata, 0)).toEqual({
      phase: 'work',
      round: 1,
      remaining: 20,
      total: 230,
    });
    expect(intervalState(tabata, 19)).toMatchObject({ phase: 'work', round: 1, remaining: 1 });
    expect(intervalState(tabata, 20)).toMatchObject({ phase: 'rest', round: 1, remaining: 10 });
    expect(intervalState(tabata, 30)).toMatchObject({ phase: 'work', round: 2, remaining: 20 });
    expect(intervalState(tabata, 229)).toMatchObject({ phase: 'work', round: 8, remaining: 1 });
    expect(intervalState(tabata, 230)).toMatchObject({ phase: 'done', round: 8 });
  });
  it('handles EMOM with no rest phase', () => {
    expect(intervalState(emom, 59)).toMatchObject({ phase: 'work', round: 1 });
    expect(intervalState(emom, 60)).toMatchObject({ phase: 'work', round: 2, remaining: 60 });
    expect(intervalState(emom, 600)).toMatchObject({ phase: 'done' });
  });
  it('announces phases in plain words', () => {
    expect(phaseCue(tabata, intervalState(tabata, 0))).toBe('⚡ Work! Round 1 of 8, 20 s.');
    expect(phaseCue(tabata, intervalState(tabata, 25))).toBe('😮‍💨 Rest 10 s. Round 2 next.');
    expect(phaseCue(tabata, intervalState(tabata, 999))).toMatch(/Done! 8 rounds/);
    expect(formatSeconds(65)).toBe('1:05');
  });
});

describe('editable interval plan', () => {
  it('keeps typed numbers whole and inside the limits', () => {
    expect(clampIntervalPlan({ workSeconds: 30.4, restSeconds: 15, rounds: 4 }, tabata)).toEqual({
      workSeconds: 30,
      restSeconds: 15,
      rounds: 4,
    });
    expect(clampIntervalPlan({ workSeconds: 1, restSeconds: -5, rounds: 999 }, tabata)).toEqual({
      workSeconds: 5,
      restSeconds: 0,
      rounds: 50,
    });
    expect(clampIntervalPlan({ workSeconds: Number.NaN }, tabata).workSeconds).toBe(20);
  });
  it('names a preset only when every number matches', () => {
    expect(matchingPreset({ workSeconds: 20, restSeconds: 10, rounds: 8 })?.id).toBe('tabata');
    expect(matchingPreset({ workSeconds: 25, restSeconds: 10, rounds: 8 })).toBeNull();
  });
  it('a longer plan mid-run continues from the same elapsed time', () => {
    const longer = clampIntervalPlan({ rounds: 10 }, tabata);
    expect(intervalState(tabata, 235)).toMatchObject({ phase: 'done' });
    expect(intervalState(longer, 235)).toMatchObject({ phase: 'rest', round: 8 });
  });
});

describe('quick cues', () => {
  it('fit the private cue limit and have unique ids', () => {
    expect(new Set(QUICK_CUES.map((cue) => cue.id)).size).toBe(QUICK_CUES.length);
    for (const cue of QUICK_CUES) expect(cue.text.length).toBeLessThanOrEqual(600);
  });
});
