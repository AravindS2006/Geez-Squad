import { describe, expect, it } from 'vitest';
import {
  effectiveLiveBlock,
  isLiveModeAllowed,
  liveModeChoices,
  liveModeLabel,
  liveTargetSchema,
  mergeLiveTarget,
  parseLiveTarget,
} from '@/lib/live-target';
import type { Block } from '@/lib/types';

const plan: Block[] = [
  { id: 'b1', exercise: 'squat', sets: 3, reps: 12, rest: 60 },
  { id: 'b2', exercise: 'curl', sets: 2, reps: 10, rest: 45, armMode: 'both' },
];

describe('live target', () => {
  it('offers a side choice only where the movement has more than one', () => {
    expect(liveModeChoices('curl')).toEqual(['left', 'right', 'both', 'alternating']);
    expect(liveModeChoices('highknees')).toEqual([]);
    expect(liveModeChoices('squat')).toEqual([]);
    expect(isLiveModeAllowed('curl', 'left')).toBe(true);
    expect(isLiveModeAllowed('squat', 'left')).toBe(false);
  });
  it('words the choice for coaches', () => {
    expect(liveModeLabel('curl', 'left')).toBe('Left arm only');
    expect(liveModeLabel('curl', 'both')).toBe('Both together');
    expect(liveModeLabel('curl', 'alternating')).toBe('Alternating');
  });
  it('keeps the plan block when the coach chose nothing (unchanged behaviour)', () => {
    expect(effectiveLiveBlock(plan, 'b2', 'curl', null)).toBe(plan[1]);
    expect(effectiveLiveBlock(plan, undefined, 'squat', null)).toBe(plan[0]);
    expect(effectiveLiveBlock(plan, null, 'curl', null)).toBeUndefined();
  });
  it('lays the coach choice over the plan block, keeping its identity', () => {
    expect(effectiveLiveBlock(plan, 'b2', 'curl', { armMode: 'left', reps: 8 })).toEqual({
      ...plan[1],
      armMode: 'left',
      reps: 8,
    });
  });
  it('builds an id-less block from the movement defaults without a plan', () => {
    const block = effectiveLiveBlock(undefined, null, 'curl', { armMode: 'right', sets: 4 });
    expect(block).toEqual({ exercise: 'curl', sets: 4, reps: 12, rest: 60, armMode: 'right' });
    expect(block?.id).toBeUndefined();
  });
  it('merges edits and reports a mode change only when the mode really changes', () => {
    expect(mergeLiveTarget(null, { sets: 4 })).toEqual({
      next: { sets: 4 },
      modeChanged: false,
    });
    expect(mergeLiveTarget({ sets: 4 }, { armMode: 'left' })).toEqual({
      next: { sets: 4, armMode: 'left' },
      modeChanged: true,
    });
    expect(mergeLiveTarget({ armMode: 'left' }, { armMode: 'left', reps: 6 }).modeChanged).toBe(
      false,
    );
  });
  it('rejects out-of-range or unknown values and ignores unreadable stored ones', () => {
    expect(liveTargetSchema.safeParse({ sets: 0 }).success).toBe(false);
    expect(liveTargetSchema.safeParse({ reps: 121 }).success).toBe(false);
    expect(liveTargetSchema.safeParse({ armMode: 'sideways' }).success).toBe(false);
    expect(liveTargetSchema.safeParse({ sets: 2, extra: 1 }).success).toBe(false);
    expect(parseLiveTarget({ sets: 'many' })).toBeNull();
    expect(parseLiveTarget({})).toBeNull();
    expect(parseLiveTarget(null)).toBeNull();
    expect(parseLiveTarget({ armMode: 'both', reps: 10 })).toEqual({ armMode: 'both', reps: 10 });
  });
});
