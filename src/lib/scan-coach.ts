/**
 * What the body scan's voice coach says, and when it stays quiet.
 *
 * The phone stands 2–3 m away, so the scan talks the person through it like a coach on the
 * floor: short, warm, specific lines, a little variety, and no nagging. A correction is said
 * once it has held for a moment, repeated only after a longer and longer wait, and never more
 * than three times in one test; after that the coach offers the skip instead of repeating.
 *
 * Pure (no browser APIs), so the script and the anti-nag rules are unit tested.
 */
import type { ScanStep, StepId, StepResult } from './body-check';

const NUMBER_WORDS = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];
const word = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** Pick one of several phrasings; `n` (how many times it was said) varies it without randomness. */
export const pick = (lines: readonly string[], n: number) => lines[Math.abs(n) % lines.length];

/** How the coach introduces each test: what to do, in the words a coach would use. */
const INTRO: Record<StepId, string> = {
  'posture-front':
    'Face me, feet about hip-width apart, and let your arms hang relaxed by your sides.',
  'posture-side':
    'Now turn sideways, so one shoulder points at me. Look straight ahead and stand like you normally do.',
  reach: 'Face me again, arms down by your sides. When I say go, raise both arms up overhead.',
  squat:
    'Squat test. Face me, feet shoulder-width apart, arms out in front. You will squat for thirty seconds.',
  'balance-left':
    'Balance on your left leg. Hands on your hips, and stand near a wall in case you need it.',
  'balance-right': 'Same again on the other side. This time you will stand on your right leg.',
  fold: 'Toe touch. Turn sideways to me with your feet together and your knees straight.',
  plank:
    'Last one, the plank. Put the phone on the floor, side-on to you, and get down onto your forearms.',
};

/** The instruction said on "go", when the capture starts. */
const GO: Record<StepId, string> = {
  'posture-front': 'Hold still and breathe normally.',
  'posture-side': 'Hold still, eyes straight ahead.',
  reach: 'Go. Arms up overhead, as high as you comfortably can, and hold.',
  squat: 'Go! Sit down and stand up, nice and steady.',
  'balance-left': 'Go. Lift your right foot and hold.',
  'balance-right': 'Go. Lift your left foot and hold.',
  fold: 'Go. Reach slowly down towards your toes, knees straight. No bouncing.',
  plank: 'Go. Hold a straight line from your head to your heels.',
};

export function introLine(step: ScanStep, index: number, total: number) {
  const opener =
    index === 0
      ? "Let's get started. Test one of " + word(total) + '.'
      : `Test ${word(index + 1)} of ${word(total)}.`;
  return `${opener} ${INTRO[step.id]}`;
}

export const goLine = (step: ScanStep) => GO[step.id];

/** The countdown, spoken as words so every voice reads it the same. */
export const countLine = (n: number) => (n === 3 ? 'Three' : n === 2 ? 'Two' : 'One');

/** Coaching lines for each framing hint `checkFraming` can return. */
const HINTS: { match: RegExp; key: string; lines: string[] }[] = [
  {
    match: /Step into the frame/,
    key: 'missing',
    lines: [
      "I can't see you yet. Step in front of the camera.",
      'Come on into view so I can see you.',
    ],
  },
  {
    match: /whole body/,
    key: 'body',
    lines: ['Take a step back for me, I need to see all of you.', 'A little further back, please.'],
  },
  {
    match: /feet/,
    key: 'feet',
    lines: [
      'Step back a little, I need to see your feet.',
      "I've lost your feet. Back up a step, or tilt the phone down.",
    ],
  },
  {
    match: /head/,
    key: 'head',
    lines: [
      "Your head's out of the picture. Step back, or tilt the phone up a little.",
      'Back up a touch so I can see your head.',
    ],
  },
  {
    match: /closer/,
    key: 'closer',
    lines: ['Come a little closer to the camera.', "You're a bit far away. Take a step in."],
  },
  {
    match: /face the camera/i,
    key: 'face',
    lines: ['Turn and face me.', 'Square up to the camera for this one.'],
  },
  {
    match: /sideways/,
    key: 'side',
    lines: ['Turn sideways, one shoulder towards me.', 'Side-on to the camera, please.'],
  },
  {
    match: /plank/,
    key: 'plank',
    lines: ['Get down into your plank, side-on to me.', "Down into the plank when you're ready."],
  },
  {
    match: /shoulders to feet/,
    key: 'plank-view',
    lines: ['Move back so I can see you from shoulders to feet.'],
  },
];

export function hintKey(hint: string) {
  return HINTS.find((h) => h.match.test(hint))?.key ?? hint;
}
function hintLines(hint: string) {
  return HINTS.find((h) => h.match.test(hint))?.lines ?? [hint];
}

/** Per-test memory of what the coach already said. */
export type CoachMemory = {
  /** Times each correction was said in this test. */
  said: Record<string, number>;
  /** When each correction was last said (ms). */
  at: Record<string, number>;
  /** When the coach last said anything (ms). */
  lastSpoke: number;
  offeredSkip: boolean;
  praised: boolean;
};
export const freshMemory = (): CoachMemory => ({
  said: {},
  at: {},
  lastSpoke: -Infinity,
  offeredSkip: false,
  praised: false,
});

/** A correction has to hold this long before it is said (no reacting to flicker). */
export const HINT_SETTLE_MS = 1500;
/** Quiet time after anything the coach says before a new correction. */
const GAP_MS = 4000;
/** Wait before saying the same correction again: 2nd time, then 3rd time. */
const REPEAT_MS = [0, 12000, 25000];
const MAX_REPEATS = 3;

/**
 * Should the coach say this correction now? Returns the line (or null) and the memory to keep.
 * The same correction is said at most three times per test, each time after a longer wait and
 * in different words; then the coach offers the skip once and stays quiet about it.
 */
export function correction(
  memory: CoachMemory,
  hint: string,
  now: number,
): { line: string | null; memory: CoachMemory } {
  if (now - memory.lastSpoke < GAP_MS) return { line: null, memory };
  const key = hintKey(hint);
  const count = memory.said[key] ?? 0;
  if (count >= MAX_REPEATS) {
    if (memory.offeredSkip) return { line: null, memory };
    return {
      line: "Take your time. If it isn't working, you can skip this test on the screen.",
      memory: { ...memory, offeredSkip: true, lastSpoke: now },
    };
  }
  if (count > 0 && now - (memory.at[key] ?? -Infinity) < REPEAT_MS[count]) {
    return { line: null, memory };
  }
  return {
    line: pick(hintLines(hint), count),
    memory: {
      ...memory,
      said: { ...memory.said, [key]: count + 1 },
      at: { ...memory.at, [key]: now },
      lastSpoke: now,
    },
  };
}

/** Said once per test when the person gets into position. */
export function readyLine(memory: CoachMemory, now: number, variety = 0) {
  if (memory.praised) return { line: null, memory };
  return {
    line: pick(
      ['Perfect, hold it right there.', "That's it, stay there.", 'Great, hold that.'],
      variety,
    ),
    memory: { ...memory, praised: true, lastSpoke: now },
  };
}

/** Encouragement during the long tests, keyed by elapsed seconds; said once each. */
export function progressLine(step: ScanStep, seconds: number, reps: number | null) {
  if (step.id === 'squat') {
    if (seconds === 15) return `Halfway there${reps ? `, ${word(reps)} so far` : ''}. Keep going.`;
    if (seconds === 25) return 'Last five seconds, push!';
    return null;
  }
  if (step.id === 'balance-left' || step.id === 'balance-right') {
    if (seconds === 10) return 'Ten seconds. Nice and steady.';
    if (seconds === 20) return 'Twenty seconds. Almost there.';
    return null;
  }
  if (step.id === 'plank') {
    if (seconds === 15) return 'Fifteen seconds. Keep your hips level.';
    if (seconds === 30) return 'Thirty seconds, halfway. Breathe.';
    if (seconds === 45) return 'Fifteen more seconds. You can do it.';
    return null;
  }
  return null;
}

/** Counting squat reps out loud, the way a coach does. */
export const repLine = (n: number) => (n <= 10 ? word(n) : String(n));

export function resultLine(result: StepResult, isLast: boolean) {
  if (result.status !== 'done')
    return isLast
      ? "I couldn't quite catch that one. No worries."
      : "I couldn't quite catch that one. No worries, let's move on.";
  const first = result.metrics[0]?.detail;
  const praise = pick(['Nice work.', 'Good job.', 'Well done.'], result.metrics.length);
  return first ? `${praise} ${first}.` : praise;
}

export const LOST_LINE = 'I lost you there. Step back into the frame and we will go again.';
export const RESET_LINE = "Hold on, let's reset.";
export const WELCOME_BACK_LINE = "Welcome back. Let's pick up where we left off.";
export const REPORT_LINE = "That's everything. Great job! Your report is ready on the screen.";
