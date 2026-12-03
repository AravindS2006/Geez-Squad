/**
 * The landing page's frame budget. The motion governor samples real frame times on the
 * visitor's device for a few seconds and asks this module whether full motion stays smooth
 * there. Pure, so the thresholds are unit tested.
 */

export type MotionLevel = 'full' | 'lite';

/** Fewer samples than this (a hidden tab, a very short window) is no evidence either way. */
export const MIN_SAMPLES = 45;
/** A frame slower than this missed at least one 30 fps deadline: a visible stutter. */
export const JANK_MS = 34;

/**
 * Lite motion when the device cannot hold a smooth rate: a median frame slower than 22 ms
 * (under ~45 fps sustained) or at least a quarter of frames stuttering. Deltas are
 * milliseconds between animation frames; long gaps (a backgrounded tab) are ignored.
 */
export function motionVerdict(deltas: number[]): MotionLevel {
  const frames = deltas.filter((delta) => delta > 0 && delta < 1000);
  if (frames.length < MIN_SAMPLES) return 'full';
  const sorted = [...frames].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  const janky = frames.filter((delta) => delta > JANK_MS).length / frames.length;
  return median > 22 || janky >= 0.25 ? 'lite' : 'full';
}
