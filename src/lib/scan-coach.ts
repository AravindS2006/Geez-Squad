/**
 * What the body scan's voice coach says, and when it stays quiet.
 *
 * The phone stands 2–3 m away, so the scan talks the person through it like a coach on the
 * floor: short, warm, specific lines, a little variety, and no nagging. A correction is said
 * once it has held for a moment, repeated only after a longer and longer wait, and never more
 * than three times in one test; after that the coach offers the skip instead of repeating.
 *
 * Every line is fixed text (`allCoachLines()`), so each one is pre-recorded as a natural voice
 * clip in public/coach-voice/ (scripts/coach-voice.mjs). The page plays those clips, which works
 * on any phone, and falls back to the browser's own speech only for a line without a clip.
 * A spoken cue is a list of lines played in order.
 *
 * Pure, with no runtime imports (only types), so Node can load it for the clip generator and
 * the script and the anti-nag rules are unit tested.
 */
import type { StepId } from './body-check';

export type Band = 'excellent' | 'good' | 'fair' | 'work';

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
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty'];
/** Numbers as words up to 49 ("thirty-two"), so every voice reads them the same. */
export function numberWord(n: number) {
  if (n < NUMBER_WORDS.length) return NUMBER_WORDS[n];
  const tens = TENS[Math.floor(n / 10)];
  if (!tens) return String(n);
  return n % 10 ? `${tens}-${NUMBER_WORDS[n % 10]}` : tens;
}
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

/** Pick one of several phrasings; `n` (how many times it was said) varies it without randomness. */
export const pick = (lines: readonly string[], n: number) => lines[Math.abs(n) % lines.length];

/** How the coach introduces each test, in scan order. */
const INTRO: Record<StepId, string> = {
  'posture-front':
    'Please face the camera, with your feet hip-width apart and your arms relaxed at your sides.',
  'posture-side':
    'Now turn sideways, with one shoulder toward the camera. Look straight ahead and stand naturally.',
  reach:
    'Please face the camera again, arms at your sides. When I say go, raise both arms overhead.',
  squat:
    'Squat test. Face the camera, feet shoulder-width apart, arms out in front. This test lasts thirty seconds.',
  'balance-left':
    'Single-leg balance, left leg. Place your hands on your hips, and stand near a wall for support if needed.',
  'balance-right': 'Now the same test on your right leg.',
  fold: 'Toe touch. Stand sideways to the camera, feet together and knees straight.',
  plank:
    'Final test, the plank. Place the device on the floor, side-on to you, and get into a forearm plank.',
};
export const COACH_STEP_ORDER = Object.keys(INTRO) as StepId[];

/** The instruction said on "go", when the capture starts. */
const GO: Record<StepId, string> = {
  'posture-front': 'Hold still and breathe normally.',
  'posture-side': 'Hold still, eyes straight ahead.',
  reach: 'Begin. Raise your arms overhead as far as is comfortable, and hold.',
  squat: 'Begin. Squat down and stand up at a steady pace.',
  'balance-left': 'Begin. Lift your right foot and hold.',
  'balance-right': 'Begin. Lift your left foot and hold.',
  fold: 'Begin. Reach slowly toward your toes, keeping your knees straight.',
  plank: 'Begin. Hold a straight line from your head to your heels.',
};

/** What the coach says about each test's result, by its score band. */
const RESULT: Record<StepId, Record<Band, string>> = {
  'posture-front': {
    excellent: 'Your posture is very well balanced.',
    good: 'Your posture is well balanced.',
    fair: 'There is a slight imbalance from side to side. Your report shows what to work on.',
    work: 'There is a noticeable imbalance. Your report has exercises to correct it.',
  },
  'posture-side': {
    excellent: 'Excellent upright posture from the side.',
    good: 'Good posture from the side.',
    fair: 'Your head and shoulders sit slightly forward. Your report covers how to improve this.',
    work: 'Your head and shoulders sit well forward. Your report has the corrective exercises.',
  },
  reach: {
    excellent: 'Excellent shoulder mobility.',
    good: 'Good overhead reach.',
    fair: 'Your shoulders are slightly restricted overhead.',
    work: 'Your shoulders are restricted overhead. This is a priority to work on.',
  },
  squat: {
    excellent: 'Excellent leg strength.',
    good: 'Good leg strength.',
    fair: 'Fair leg strength, with room to improve.',
    work: 'Leg strength is an area to develop.',
  },
  'balance-left': {
    excellent: 'Excellent balance.',
    good: 'Good, steady balance.',
    fair: 'Fair balance, with some movement.',
    work: 'Balance on this leg is an area to develop.',
  },
  'balance-right': {
    excellent: 'Excellent balance on this side as well.',
    good: 'Good, steady balance on this side.',
    fair: 'Fair balance on this side, with some movement.',
    work: 'Balance on this side is an area to develop.',
  },
  fold: {
    excellent: 'Excellent flexibility.',
    good: 'Good flexibility.',
    fair: 'The backs of your legs are slightly tight.',
    work: 'The backs of your legs are tight. Regular stretching will help.',
  },
  plank: {
    excellent: 'Excellent core strength.',
    good: 'Good core strength.',
    fair: 'Fair core strength, with room to improve.',
    work: 'Core strength is an area to develop.',
  },
};

const PRAISE = ['Well done.', 'Very good.', 'Good work.'];
const READY = ['That is good, hold that position.', 'Good, stay there.', 'Hold that position.'];
const UNCLEAR = 'That test could not be measured clearly.';
const UNCLEAR_NEXT = 'That test could not be measured clearly. We will move on.';
export const SKIP_OFFER = 'If this position is difficult, you can skip this test on the screen.';
export const LOST_LINE = 'I can no longer see you. Please step back into the frame.';
export const RESET_LINE = 'The countdown has stopped.';
export const WELCOME_BACK_LINE = 'Welcome back. We will continue from where you left off.';
export const REPORT_LINE = 'The fitness check is complete. Your report is ready on the screen.';
export const RETRY_LINE = 'We will repeat that test.';
export const VOICE_ON_LINE = 'Voice guidance on.';
/** Rep counts are recorded up to this number; higher counts use the browser voice. */
export const MAX_RECORDED_REP = 40;

export function introLine(id: StepId, index: number, total: number) {
  const opener =
    index === 0
      ? `Let's begin. Test one of ${numberWord(total)}.`
      : `Test ${numberWord(index + 1)} of ${numberWord(total)}.`;
  return `${opener} ${INTRO[id]}`;
}

export const goLine = (id: StepId) => GO[id];

/** The countdown, spoken as words so every voice reads it the same. */
export const countLine = (n: number) => (n === 3 ? 'Three' : n === 2 ? 'Two' : 'One');

/** Coaching lines for each framing hint `checkFraming` can return. */
const HINTS: { match: RegExp; key: string; lines: string[] }[] = [
  {
    match: /Step into the frame/,
    key: 'missing',
    lines: ["I can't see you yet. Please step in front of the camera.", 'Please step into view.'],
  },
  {
    match: /whole body/,
    key: 'body',
    lines: ['Please step back so your whole body is in view.', 'A little further back, please.'],
  },
  {
    match: /feet/,
    key: 'feet',
    lines: [
      'Please step back so your feet are in view.',
      'Your feet are out of view. Step back, or tilt the device down.',
    ],
  },
  {
    match: /head/,
    key: 'head',
    lines: [
      'Your head is out of view. Step back, or tilt the device up slightly.',
      'Please step back so your head is in view.',
    ],
  },
  {
    match: /closer/,
    key: 'closer',
    lines: ['Please come a little closer to the camera.', 'Take one step toward the camera.'],
  },
  {
    match: /face the camera/i,
    key: 'face',
    lines: ['Please turn to face the camera.', 'Face the camera directly for this test.'],
  },
  {
    match: /sideways/,
    key: 'side',
    lines: [
      'Please turn sideways, one shoulder toward the camera.',
      'Stand side-on to the camera, please.',
    ],
  },
  {
    match: /plank/,
    key: 'plank',
    lines: [
      'Please get into your plank, side-on to the camera.',
      'Move into the plank when ready.',
    ],
  },
  {
    match: /shoulders to feet/,
    key: 'plank-view',
    lines: ['Please move back so you are in view from shoulders to feet.'],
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
    return { line: SKIP_OFFER, memory: { ...memory, offeredSkip: true, lastSpoke: now } };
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
    line: pick(READY, variety),
    memory: { ...memory, praised: true, lastSpoke: now },
  };
}

/** Encouragement during the long tests, keyed by elapsed seconds; said once each. */
export function progressLine(id: StepId, seconds: number) {
  if (id === 'squat') {
    if (seconds === 15) return 'Halfway. Keep a steady pace.';
    if (seconds === 25) return 'Last five seconds.';
    return null;
  }
  if (id === 'balance-left' || id === 'balance-right') {
    if (seconds === 10) return 'Ten seconds. Stay steady.';
    if (seconds === 20) return 'Twenty seconds. Nearly done.';
    return null;
  }
  if (id === 'plank') {
    if (seconds === 15) return 'Fifteen seconds. Keep your hips level.';
    if (seconds === 30) return 'Thirty seconds. Halfway. Keep breathing.';
    if (seconds === 45) return 'Fifteen seconds remaining.';
    return null;
  }
  return null;
}

/** Counting squat reps out loud, the way a coach does. */
export const repLine = (n: number) => capital(numberWord(n));

/** What the coach says when a test is saved: praise and a word on the result. */
export function resultLines(
  id: StepId,
  status: 'done' | 'skipped' | 'unclear',
  band: Band | null,
  isLast: boolean,
  variety = 0,
): string[] {
  if (status !== 'done' || !band) return [isLast ? UNCLEAR : UNCLEAR_NEXT];
  return band === 'excellent' || band === 'good'
    ? [pick(PRAISE, variety), RESULT[id][band]]
    : [RESULT[id][band]];
}

/** Every line the coach can say, for the recorded clips. */
export function allCoachLines(): string[] {
  const lines = new Set<string>();
  const total = COACH_STEP_ORDER.length;
  COACH_STEP_ORDER.forEach((id, index) => {
    lines.add(introLine(id, index, total));
    lines.add(goLine(id));
    for (const band of Object.values(RESULT[id])) lines.add(band);
    for (let s = 0; s <= 60; s += 1) {
      const line = progressLine(id, s);
      if (line) lines.add(line);
    }
  });
  for (const n of [3, 2, 1]) lines.add(countLine(n));
  for (const hint of HINTS) hint.lines.forEach((line) => lines.add(line));
  for (let n = 1; n <= MAX_RECORDED_REP; n += 1) lines.add(repLine(n));
  [
    ...PRAISE,
    ...READY,
    UNCLEAR,
    UNCLEAR_NEXT,
    SKIP_OFFER,
    LOST_LINE,
    RESET_LINE,
    WELCOME_BACK_LINE,
    REPORT_LINE,
    RETRY_LINE,
    VOICE_ON_LINE,
  ].forEach((line) => lines.add(line));
  return [...lines];
}

/** File name of a line's recorded clip: FNV-1a of the exact text, so a changed line needs a new clip. */
export function coachClipName(text: string) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `${hash.toString(16).padStart(8, '0')}.mp3`;
}
