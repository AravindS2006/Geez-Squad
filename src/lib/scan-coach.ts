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
    'Last one, the plank. Put the phone on the floor, side-on to you, and get down on your arms.',
};
export const COACH_STEP_ORDER = Object.keys(INTRO) as StepId[];

/** The instruction said on "go", when the capture starts. */
const GO: Record<StepId, string> = {
  'posture-front': 'Hold still and breathe normally.',
  'posture-side': 'Hold still, eyes straight ahead.',
  reach: 'Go. Arms up overhead, as high as you comfortably can, and hold.',
  squat: 'Go! Sit down and stand up, nice and steady.',
  'balance-left': 'Go. Lift your right foot and hold.',
  'balance-right': 'Go. Lift your left foot and hold.',
  fold: 'Go. Reach slowly down to your toes, knees straight. No bouncing.',
  plank: 'Go. Hold a straight line from your head to your heels.',
};

/** What the coach says about each test's result, by its score band. */
const RESULT: Record<StepId, Record<Band, string>> = {
  'posture-front': {
    excellent: 'Your posture looks really well balanced.',
    good: 'Your posture looks pretty balanced.',
    fair: "You're a little uneven side to side. Your report shows what to work on.",
    work: "There's some imbalance there. Your report shows you how to fix it.",
  },
  'posture-side': {
    excellent: 'Lovely, tall posture from the side.',
    good: 'Good posture from the side.',
    fair: 'Your head and shoulders drift forward a little. We will work on that.',
    work: 'Your head and shoulders sit quite far forward. Your report has the fixes.',
  },
  reach: {
    excellent: 'Great shoulder mobility.',
    good: 'Good reach overhead.',
    fair: 'Your shoulders are a bit tight overhead.',
    work: 'Your shoulders are tight overhead. That is one to work on.',
  },
  squat: {
    excellent: 'Strong legs, great squats.',
    good: 'Solid squats.',
    fair: 'Decent squats, with room to build.',
    work: 'Your squats need some work. We will build them up.',
  },
  'balance-left': {
    excellent: 'Rock solid balance.',
    good: 'Good, steady balance.',
    fair: 'A little wobbly, but not bad.',
    work: 'Balance on that leg needs some work.',
  },
  'balance-right': {
    excellent: 'Rock solid on that side too.',
    good: 'Good and steady on that side.',
    fair: 'A bit wobbly on that side.',
    work: 'That side needs some balance work.',
  },
  fold: {
    excellent: 'Excellent flexibility.',
    good: 'Good flexibility.',
    fair: 'The backs of your legs are a little tight.',
    work: 'The backs of your legs are tight. Stretching will help a lot.',
  },
  plank: {
    excellent: 'Super strong core.',
    good: 'Good, strong plank.',
    fair: 'Decent plank. Your core can get stronger.',
    work: 'Your core needs some work. We will get it there.',
  },
};

const PRAISE = ['Nice work.', 'Good job.', 'Well done.'];
const READY = ['Perfect, hold it right there.', 'Yes, stay right there.', 'Great, hold that.'];
const UNCLEAR = "I couldn't quite catch that one. All good.";
const UNCLEAR_NEXT = "I couldn't quite catch that one. All good, let's move on.";
export const SKIP_OFFER =
  "Take your time. If it isn't working, you can skip this test on the screen.";
export const LOST_LINE = 'I lost you there. Step back into the frame and we will go again.';
export const RESET_LINE = "Hold on, let's reset.";
export const WELCOME_BACK_LINE = "Welcome back. Let's pick up where we left off.";
export const REPORT_LINE = 'All done. Great job! Your report is ready on the screen.';
export const RETRY_LINE = "Okay, let's do that one again.";
export const VOICE_ON_LINE = 'Voice coach on.';
/** Rep counts are recorded up to this number; higher counts use the browser voice. */
export const MAX_RECORDED_REP = 40;

export function introLine(id: StepId, index: number, total: number) {
  const opener =
    index === 0
      ? `Let's get started. Test one of ${numberWord(total)}.`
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
      'Your head is out of the picture. Step back, or tilt the phone up a little.',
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
    lines: ['Turn sideways, one shoulder to me.', 'Side-on to the camera, please.'],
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
    if (seconds === 15) return 'Halfway there. Keep going.';
    if (seconds === 25) return 'Last five seconds, push!';
    return null;
  }
  if (id === 'balance-left' || id === 'balance-right') {
    if (seconds === 10) return 'Ten seconds. Nice and steady.';
    if (seconds === 20) return 'Twenty seconds. Almost there.';
    return null;
  }
  if (id === 'plank') {
    if (seconds === 15) return 'Fifteen seconds. Keep your hips level.';
    if (seconds === 30) return 'Thirty seconds, halfway. Breathe.';
    if (seconds === 45) return 'Fifteen more seconds. You can do it.';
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
