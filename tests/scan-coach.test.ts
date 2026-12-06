import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkFraming, SCAN_STEPS } from '@/lib/body-check';
import {
  allCoachLines,
  coachClipName,
  COACH_STEP_ORDER,
  correction,
  countLine,
  freshMemory,
  goLine,
  hintKey,
  introLine,
  progressLine,
  readyLine,
  resultLines,
} from '@/lib/scan-coach';

const SIDEWAYS = 'Turn sideways, one shoulder to the camera';

/** Run the coach against a hint that never gets fixed, sampling every 500 ms. */
function nag(hint: string, seconds: number) {
  let memory = freshMemory();
  const said: { at: number; line: string }[] = [];
  for (let t = 0; t <= seconds * 1000; t += 500) {
    const next = correction(memory, hint, t);
    memory = next.memory;
    if (next.line) said.push({ at: t, line: next.line });
  }
  return said;
}

describe('voice coach: no nagging', () => {
  it('says an unfixed correction at most three times, further apart, then offers the skip once', () => {
    const said = nag(SIDEWAYS, 180);
    expect(said).toHaveLength(4);
    const [first, second, third, last] = said;
    expect(second.at - first.at).toBeGreaterThanOrEqual(12000);
    expect(third.at - second.at).toBeGreaterThanOrEqual(25000);
    expect(last.line).toMatch(/skip this test/);
    // Different words the second time, so it does not sound like a recording.
    expect(second.line).not.toBe(first.line);
  });
  it('keeps a quiet gap after anything it says, even when the problem changes', () => {
    let memory = freshMemory();
    const first = correction(memory, SIDEWAYS, 0);
    memory = first.memory;
    expect(first.line).not.toBeNull();
    expect(correction(memory, 'Step into the frame', 1000).line).toBeNull();
    expect(correction(memory, 'Step into the frame', 4500).line).toMatch(/can't see you/);
  });
  it('treats "countdown stopped" as the same correction, not a new one', () => {
    expect(hintKey(`Countdown stopped. ${SIDEWAYS}`)).toBe(hintKey(SIDEWAYS));
    expect(hintKey('Countdown stopped. Step into the frame')).toBe(hintKey('Step into the frame'));
  });
  it('has a coaching line for every framing hint the scan can give', () => {
    const hints = new Set<string>();
    for (const step of SCAN_STEPS) {
      hints.add(checkFraming(step, null).hint);
    }
    hints.add('Step back so your whole body is in view');
    hints.add('Step back or tilt the camera down until your feet are in view');
    hints.add('Step back or tilt the camera up so your head is in view');
    hints.add('Come a little closer to the camera');
    hints.add('Turn to face the camera');
    hints.add(SIDEWAYS);
    hints.add('Move back so shoulders to feet are in view');
    hints.add('Get into your plank, side-on to the camera');
    for (const hint of hints) {
      const { line } = correction(freshMemory(), hint, 0);
      // A coach line, not the on-screen text read back verbatim.
      expect(line, hint).not.toBe(hint);
    }
  });
  it('praises getting into position once per test', () => {
    const first = readyLine(freshMemory(), 0);
    expect(first.line).toBeTruthy();
    expect(readyLine(first.memory, 5000).line).toBeNull();
  });
});

describe('voice coach: script', () => {
  it('introduces every test and says what to do on go', () => {
    expect(introLine('posture-front', 0, 8)).toMatch(/^Let's get started\. Test one of eight\./);
    expect(introLine('posture-side', 1, 8)).toMatch(/^Test two of eight\. .*sideways/);
    for (const step of SCAN_STEPS) expect(goLine(step.id)).toBeTruthy();
    expect([3, 2, 1].map(countLine)).toEqual(['Three', 'Two', 'One']);
  });
  it('encourages once at fixed points in the long tests', () => {
    expect(progressLine('squat', 15)).toBe('Halfway there. Keep going.');
    expect(progressLine('squat', 25)).toMatch(/Last five seconds/);
    expect(progressLine('balance-left', 10)).toMatch(/Ten seconds/);
    expect(progressLine('posture-front', 2)).toBeNull();
  });
  it('praises a good result, words a weak one plainly, and an unclear test without blame', () => {
    const good = resultLines('posture-front', 'done', 'good', false);
    expect(good).toHaveLength(2);
    expect(resultLines('posture-front', 'done', 'work', false)).toHaveLength(1);
    expect(resultLines('reach', 'unclear', null, false)[0]).toMatch(/All good, let's move on/);
  });
});

describe('voice coach: recorded clips', () => {
  const dir = path.join(process.cwd(), 'public', 'coach-voice');
  it('follows the scan order', () => {
    expect([...COACH_STEP_ORDER]).toEqual(SCAN_STEPS.map((s) => s.id));
  });
  it('has a clip for every line the coach can say, and no stray clips', () => {
    const lines = allCoachLines();
    const names = lines.map(coachClipName);
    expect(new Set(names).size).toBe(lines.length);
    for (const [i, name] of names.entries()) {
      expect(existsSync(path.join(dir, name)), lines[i]).toBe(true);
    }
    expect(readdirSync(dir).sort()).toEqual([...names].sort());
  });
  it('builds every live line from the recorded set', () => {
    const set = new Set(allCoachLines());
    for (const step of SCAN_STEPS) {
      expect(set.has(goLine(step.id))).toBe(true);
      for (const band of ['excellent', 'good', 'fair', 'work'] as const)
        for (const line of resultLines(step.id, 'done', band, false))
          expect(set.has(line)).toBe(true);
    }
    const hints = [
      SIDEWAYS,
      'Step into the frame',
      'Turn to face the camera',
      'Come a little closer to the camera',
    ];
    for (const step of SCAN_STEPS) hints.push(checkFraming(step, null).hint);
    for (const hint of hints)
      for (const { line } of nag(hint, 180)) expect(set.has(line), line).toBe(true);
    expect(set.has(readyLine(freshMemory(), 0).line ?? '')).toBe(true);
  });
});
