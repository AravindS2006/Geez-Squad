import { describe, expect, it } from 'vitest';
import { JANK_MS, MIN_SAMPLES, motionVerdict } from '@/lib/motion-budget';

const frames = (count: number, ms: number) => Array.from({ length: count }, () => ms);

describe('motion budget', () => {
  it('keeps full motion at a steady 60 or 120 fps', () => {
    expect(motionVerdict(frames(150, 16.7))).toBe('full');
    expect(motionVerdict(frames(300, 8.3))).toBe('full');
  });

  it('chooses lite motion when the median frame is slower than ~45 fps', () => {
    expect(motionVerdict(frames(80, 25))).toBe('lite');
  });

  it('chooses lite motion when a quarter of frames stutter', () => {
    expect(motionVerdict([...frames(75, 16.7), ...frames(25, JANK_MS + 10)])).toBe('lite');
    expect(motionVerdict([...frames(85, 16.7), ...frames(15, JANK_MS + 10)])).toBe('full');
  });

  it('needs enough samples and ignores backgrounded gaps', () => {
    expect(motionVerdict(frames(MIN_SAMPLES - 1, 60))).toBe('full');
    expect(motionVerdict([...frames(100, 16.7), 5000, 0, -3])).toBe('full');
  });
});
