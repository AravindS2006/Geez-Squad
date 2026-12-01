/**
 * The coach logbook's brain, replacing the paper notebook coaches keep for online and studio
 * clients. Pure and unit tested:
 *
 * - `parseWorkoutNotes` reads notebook shorthand ("squat 3x12 20kg", "plank 3x45s",
 *   "90/90 hip switch 2x8 each side", "bench 12,10,8 @ 40kg", "walk 20 min") into logged
 *   exercises. Names match the exercise library (with plurals, spellings and small typos);
 *   anything else is kept as the coach typed it, never dropped or guessed.
 * - `sessionEnergy` estimates calories burned from the sets, the session length and body
 *   weight (MET × 3.5 × kg ÷ 200 per minute), labelled as an estimate.
 * - `lastTime`, `describeSets` and `progressionHint` remember what the trainee did last
 *   time and suggest the next small step (double progression), so the coach never has to
 *   flip back through pages.
 * - `logbookSummary` rolls logged sessions up for reports.
 */
import { exerciseLibrary } from './exercise-library';
import { GROUP_MET } from './calorie-math';
import type { FloorExercise } from './studio-floor';

type LoggedSet = FloorExercise['sets'][number];
export type LoggedExercise = FloorExercise;

// ---------- Exercise names ----------

/** Extra names coaches write for library exercises (lower case). */
const ALIASES: Record<string, string[]> = {
  squat: ['squat', 'squats', 'air squat', 'bodyweight squat'],
  pushup: ['push up', 'push ups', 'pushup', 'pushups', 'press up'],
  curl: ['curl', 'curls', 'bicep curl', 'biceps curl', 'db curl', 'dumbbell curl'],
  plank: ['plank', 'planks', 'front plank'],
  lunge: ['lunge', 'lunges', 'stationary lunge', 'split squat'],
  shoulderpress: ['shoulder press', 'ohp', 'overhead press', 'military press'],
  lateralraise: ['lateral raise', 'lateral raises', 'side raise'],
  jumpingjack: ['jumping jack', 'jumping jacks', 'jj'],
  glutebridge: ['glute bridge', 'glute bridges', 'hip bridge', 'bridge'],
  crunch: ['crunch', 'crunches'],
  row: ['row', 'rows', 'bent over row', 'db row', 'dumbbell row'],
  sideplank: ['side plank', 'side planks'],
  hammercurl: ['hammer curl', 'hammer curls'],
  gobletsquat: ['goblet squat', 'goblet squats'],
  sumosquat: ['sumo squat', 'sumo squats'],
  reverselunge: ['reverse lunge', 'reverse lunges'],
  inclinepushup: ['incline push up', 'incline pushup', 'incline push ups'],
  kneepushup: ['knee push up', 'knee pushup', 'knee push ups'],
  frontraise: ['front raise', 'front raises'],
  wallsit: ['wall sit', 'wall sits'],
  romaniandeadlift: ['romanian deadlift', 'rdl', 'rdls'],
  tricepsextension: ['tricep extension', 'triceps extension', 'overhead extension'],
  bandrow: ['band row', 'band rows', 'resistance band row'],
  highknees: ['high knee', 'high knees'],
  stepjack: ['step jack', 'step jacks'],
  laterallunge: ['lateral lunge', 'side lunge', 'side lunges'],
  stepup: ['step up', 'step ups', 'stepup', 'stepups'],
  calfraise: ['calf raise', 'calf raises'],
  wallpushup: ['wall push up', 'wall pushup', 'wall push ups'],
  floorpress: ['floor press', 'db floor press'],
  birddog: ['bird dog', 'bird dogs'],
  deadbug: ['dead bug', 'dead bugs', 'deadbug'],
  mountainclimber: ['mountain climber', 'mountain climbers'],
  catcow: ['cat cow', 'cat camel', 'catcow'],
  childspose: ['child pose', 'childs pose', 'child s pose', 'balasana'],
  hamstringstretch: ['hamstring stretch', 'hammy stretch'],
  duckwalk: ['duck walk', 'duck walks'],
  bearcrawl: ['bear crawl', 'bear crawls'],
  crabwalk: ['crab walk', 'crab walks'],
  deepsquathold: ['deep squat hold', 'deep squat', 'squat hold', 'malasana'],
  frogstretch: ['frog stretch', 'frog pose'],
  worldsgreatest: ['worlds greatest stretch', 'world s greatest stretch', 'wgs'],
  hip9090: ['ninetyninety', 'ninetyninety hip switch', 'hip switch', 'hip switches'],
  cossacksquat: ['cossack squat', 'cossack squats'],
  inchworm: ['inchworm', 'inchworms', 'inch worm'],
  anklerocks: ['ankle rock', 'ankle rocks', 'ankle mobility'],
  wallslides: ['wall slide', 'wall slides', 'wall angel', 'wall angels'],
  thoracicrotation: ['thoracic rotation', 't spine rotation', 'open book', 'open books'],
  spidermanlunge: ['spiderman lunge', 'spiderman lunges', 'spiderman'],
  kettlebellswing: ['kettlebell swing', 'kettlebell swings', 'kb swing', 'kb swings', 'swings'],
  skipping: ['skipping', 'skipping rope', 'jump rope', 'rope skipping'],
  battleropes: ['battle rope', 'battle ropes'],
  farmercarry: ['farmer carry', 'farmers carry', 'farmer walk', 'farmers walk'],
};

const words = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’'`]/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
const singular = (word: string) =>
  word.length > 4 && word.endsWith('es') && !word.endsWith('ses')
    ? word.slice(0, -2)
    : word.length > 3 && word.endsWith('s') && !word.endsWith('ss')
      ? word.slice(0, -1)
      : word;
/** Equal after singular forms, or one letter apart for words of six letters or more. */
function similar(a: string, b: string) {
  if (singular(a) === singular(b)) return true;
  if (Math.min(a.length, b.length) < 6 || Math.abs(a.length - b.length) > 1) return false;
  let edits = 0;
  for (let i = 0, j = 0; i < a.length || j < b.length;) {
    if (a[i] === b[j]) {
      i++;
      j++;
    } else if (++edits > 1) return false;
    else if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return true;
}

const NAMES: { id: string; name: string; alias: string[] }[] = exerciseLibrary.flatMap((item) =>
  [item.name, ...(ALIASES[item.id] ?? [])].map((alias) => ({
    id: item.id,
    name: item.name,
    alias: words(alias),
  })),
);

/** Words that describe how an exercise was done, not which one (kept in the coach's name). */
const FILLER = new Set(
  'db dumbbell dumbbells barbell bb kb kettlebell band bands light heavy slow tempo paused weighted bodyweight bw left right both alternate alternating assisted single double one two arm leg the a my'.split(
    ' ',
  ),
);

/**
 * The library exercise a written name refers to, or null for the coach's own exercise. Every
 * meaningful word must be accounted for ("jump squats" is not "squats"); the longest alias wins.
 */
export function matchExercise(name: string): { id: string; name: string } | null {
  const typed = words(name);
  const meaningful = typed.filter((word) => !FILLER.has(word));
  if (!meaningful.length) return null;
  let best: { id: string; name: string; size: number } | null = null;
  for (const entry of NAMES) {
    if (!entry.alias.length) continue;
    const covers =
      entry.alias.every((part) => typed.some((word) => similar(word, part))) &&
      meaningful.every((word) => entry.alias.some((part) => similar(word, part)));
    if (covers && (!best || entry.alias.length > best.size))
      best = { id: entry.id, name: entry.name, size: entry.alias.length };
  }
  return best && { id: best.id, name: best.name };
}

const unitOfLibrary = (id: string) =>
  exerciseLibrary.find((item) => item.id === id)?.targetUnit ?? 'reps';
const groupOf = (id: string, name: string) => {
  const known = exerciseLibrary.find((item) => item.id === id)?.group;
  if (known) return known;
  const text = name.toLowerCase();
  if (/stretch|mobility|yoga|foam|roll|breath|pose|flow|release/.test(text)) return 'Mobility';
  if (
    /run|walk|jog|cycl|bike|skip|rope|burpee|jump|sprint|row(ing)? machine|swim|treadmill|elliptical|hiit|zumba|dance/.test(
      text,
    )
  )
    return 'Conditioning';
  if (/plank|crunch|core|abs|sit ?up|leg raise|hollow|russian twist/.test(text)) return 'Core';
  return 'Strength';
};

// ---------- Notebook shorthand ----------

export type NotesParse = { exercises: LoggedExercise[]; skipped: string[] };

const customId = (name: string) =>
  `custom-${name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 30)}`;
const titleCase = (text: string) =>
  text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^./, (first) => first.toUpperCase())
    .slice(0, 60);

/** One line of shorthand into an exercise, or null when it has no exercise name. */
export function parseWorkoutLine(line: string): LoggedExercise | null {
  let text = ` ${line.toLowerCase().replace(/[×*]/g, 'x')} `;
  // Names that contain numbers, kept out of the set and rep parsing.
  text = text.replace(/\b90\s*[/-]?\s*90\b/g, ' ninetyninety ');
  // Load: "20kg", "20 kg", "@ 40", "45 lb".
  let loadKg: number | null = null;
  text = text.replace(/@?\s*(\d+(?:\.\d+)?)\s*(kg|kgs|kilo|kilos|lb|lbs)\b/, (_, value, unit) => {
    loadKg = Number(value) * (/^lb/.test(unit) ? 0.4536 : 1);
    return ' ';
  });
  text = text.replace(/@\s*(\d+(?:\.\d+)?)/, (_, value) => {
    loadKg ??= Number(value);
    return ' ';
  });
  // Per side: "each side", "per leg", "e/s", "/side".
  let perSide = false;
  text = text.replace(
    /\b(each|per|a)\s+(side|leg|arm)s?\b|\be\s*\/\s*s\b|\/\s*side\b|\beach\b/g,
    () => {
      perSide = true;
      return ' ';
    },
  );
  const toSeconds = (value: number, unit?: string) =>
    unit && /^m/.test(unit) ? value * 60 : value;
  const timeUnit = '(s|sec|secs|second|seconds|m|min|mins|minute|minutes)';
  let count = 0;
  let values: number[] = [];
  let timed: boolean | null = null;
  const take = (pattern: RegExp, read: (m: RegExpMatchArray) => void) => {
    if (values.length) return;
    const match = text.match(pattern);
    if (!match) return;
    read(match);
    text = text.replace(match[0], ' ');
  };
  // "3x12", "3 x 45s", "3x1 min"
  take(new RegExp(`\\b(\\d{1,2})\\s*x\\s*(\\d{1,4})\\s*${timeUnit}?\\b`), (m) => {
    count = Number(m[1]);
    timed = m[3] ? true : null;
    values = [toSeconds(Number(m[2]), m[3])];
  });
  // "3 sets of 12", "2 rounds of 30 sec"
  take(
    new RegExp(`\\b(\\d{1,2})\\s*(sets?|rounds?)\\s*(of|x)?\\s*(\\d{1,4})\\s*${timeUnit}?\\b`),
    (m) => {
      count = Number(m[1]);
      timed = m[5] ? true : null;
      values = [toSeconds(Number(m[4]), m[5])];
    },
  );
  // "12,10,8" or "12/10/8"
  take(/\b(\d{1,3}(?:\s*[,/]\s*\d{1,3})+)\b/, (m) => {
    values = m[1]!.split(/[,/]/).map((part) => Number(part.trim()));
    count = values.length;
  });
  // "45s", "20 min"
  take(new RegExp(`\\b(\\d{1,4})\\s*${timeUnit}\\b`), (m) => {
    count = 1;
    timed = true;
    values = [toSeconds(Number(m[1]), m[2])];
  });
  // "x10", "10 reps", "10"
  take(/\b(?:x\s*)?(\d{1,3})\s*(reps?)?\b/, (m) => {
    count = 1;
    values = [Number(m[1])];
  });
  const name = text
    .replace(/\b(sets?|reps?|rounds?|of|x|with|and|then)\b/g, ' ')
    .replace(/[^a-z\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace('ninetyninety', '90/90');
  if (!/[a-z]{2}/.test(name)) return null;
  const known = matchExercise(name.replace('90/90', 'ninetyninety'));
  const exercise = known?.id ?? customId(name);
  const seconds = timed ?? (known ? unitOfLibrary(known.id) === 'seconds' : false);
  const sets: LoggedSet[] = (
    values.length
      ? Array.from(
          { length: Math.min(12, Math.max(1, count)) },
          (_, i) => values[Math.min(i, values.length - 1)]!,
        )
      : [0]
  ).map((value) => ({
    reps: seconds ? 0 : Math.min(500, Math.max(0, Math.round(value))),
    loadKg: loadKg === null ? null : Math.min(500, Math.round(Number(loadKg) * 2) / 2),
    seconds: seconds ? Math.min(3600, Math.max(0, Math.round(value))) : null,
  }));
  return {
    exercise,
    // The coach's own words, linked to the library exercise when it is one.
    name: titleCase(name),
    sets,
    ...(perSide ? { perSide: true } : {}),
  };
}

/** Words that describe sets, not an exercise, when deciding where an exercise starts. */
const SET_WORDS =
  /\b(kg|kgs|kilos?|lbs?|s|secs?|seconds?|m|mins?|minutes?|reps?|sets?|rounds?|of|x|each|per|a|side|sides|leg|legs|arm|arms)\b/g;
const namesExercise = (text: string) =>
  /[a-z]{2}/.test(
    text
      .toLowerCase()
      .replace(/[×*]/g, 'x')
      // "40kg", "45s", "3x12": units written against the number.
      .replace(/(\d)([a-z])/g, '$1 $2')
      .replace(/([a-z])(\d)/g, '$1 $2')
      .replace(SET_WORDS, ' '),
  );

/**
 * Splits a notebook page into exercises: new lines and ";" always, and a comma when what
 * follows names an exercise ("cat cow 10, 90/90 switch 2x8"), not when it continues a rep
 * list ("bench 12, 10, 8 @ 40kg").
 */
export function splitNotes(text: string) {
  const lines: string[] = [];
  for (const row of text.split(/[\n;]/)) {
    const parts: string[] = [];
    for (const piece of row.split(',')) {
      if (parts.length && !namesExercise(piece)) parts[parts.length - 1] += `,${piece}`;
      else parts.push(piece);
    }
    lines.push(...parts);
  }
  return lines.map((part) => part.trim()).filter(Boolean);
}

/** A notebook page (one exercise per line, or separated by ";" or ", name") into exercises. */
export function parseWorkoutNotes(text: string): NotesParse {
  const exercises: LoggedExercise[] = [];
  const skipped: string[] = [];
  for (const line of splitNotes(text)) {
    if (!line) continue;
    const parsed = parseWorkoutLine(line);
    if (parsed && exercises.length < 20) exercises.push(parsed);
    else skipped.push(line);
  }
  return { exercises, skipped };
}

// ---------- Energy ----------

/** Seconds of work in a set: its time, else reps at a steady tempo (both sides if per side). */
export function setWorkSeconds(set: LoggedSet, group: string, perSide = false) {
  const tempo = group === 'Mobility' ? 4 : group === 'Conditioning' ? 1.5 : 3;
  const base = set.seconds ?? set.reps * tempo;
  return Math.max(0, base) * (perSide ? 2 : 1);
}

export const REST_MET = 1.8;
export const DEFAULT_REST_SECONDS = 45;
export const ASSUMED_WEIGHT_KG = 65;

export type SessionEnergy = {
  workMinutes: number;
  restMinutes: number;
  minutes: number;
  kcal: number;
  weightKg: number;
  weightAssumed: boolean;
};

/**
 * Calories burned in a logged session: each exercise's working time at its group's MET plus
 * the rest of the session (the clock time minus work, or 45 s between sets when no clock time
 * is known) at light activity. An estimate; never a measurement.
 */
export function sessionEnergy({
  exercises,
  minutes,
  weightKg,
}: {
  exercises: LoggedExercise[];
  minutes?: number | null;
  weightKg?: number | null;
}): SessionEnergy {
  const weight = weightKg && weightKg >= 25 && weightKg <= 300 ? weightKg : ASSUMED_WEIGHT_KG;
  let work = 0;
  let kcal = 0;
  let sets = 0;
  for (const exercise of exercises) {
    const group = groupOf(exercise.exercise, exercise.name);
    const met = GROUP_MET[group] ?? 4;
    for (const set of exercise.sets) {
      const seconds = setWorkSeconds(set, group, exercise.perSide);
      work += seconds;
      sets += 1;
      kcal += (met * 3.5 * weight * (seconds / 60)) / 200;
    }
  }
  const workMinutes = work / 60;
  const clock = minutes && minutes > 0 ? Math.min(240, minutes) : null;
  // Nothing logged yet means nothing burned, whatever the clock says.
  const restMinutes = !sets
    ? 0
    : clock !== null
      ? Math.max(0, clock - workMinutes)
      : (Math.max(0, sets - 1) * DEFAULT_REST_SECONDS) / 60;
  kcal += (REST_MET * 3.5 * weight * restMinutes) / 200;
  return {
    workMinutes: Math.round(workMinutes * 10) / 10,
    restMinutes: Math.round(restMinutes * 10) / 10,
    minutes: Math.round(workMinutes + restMinutes),
    kcal: Math.round(kcal),
    weightKg: weight,
    weightAssumed: weight !== weightKg,
  };
}

// ---------- Memory and progression ----------

export type LoggedSession = {
  date: string;
  exercises: LoggedExercise[];
};

/** The trainee's most recent sets of an exercise (sessions newest first). */
export function lastTime(sessions: LoggedSession[], exercise: string) {
  for (const session of sessions) {
    const found = session.exercises.find((item) => item.exercise === exercise);
    if (found) return { date: session.date, exercise: found };
  }
  return null;
}

const kg = (value: number) => `${Number.isInteger(value) ? value : value.toFixed(1)} kg`;

/** "3 × 12 @ 10 kg", "12, 10, 8 @ 40 kg", "3 × 45 s each side". */
export function describeSets(exercise: LoggedExercise) {
  const amounts = exercise.sets.map((set) =>
    set.seconds !== null ? `${set.seconds} s` : `${set.reps}`,
  );
  const same = amounts.every((value) => value === amounts[0]);
  const loads = [
    ...new Set(exercise.sets.map((set) => set.loadKg).filter((v): v is number => !!v)),
  ];
  const body = same ? `${exercise.sets.length} × ${amounts[0]}` : amounts.join(', ');
  const load =
    loads.length === 1
      ? ` @ ${kg(loads[0]!)}`
      : loads.length > 1
        ? ` @ ${loads.map(kg).join('/')}`
        : '';
  return `${body}${load}${exercise.perSide ? ' each side' : ''}`;
}

/**
 * The next small step from last time (double progression): when every set reached 12 reps
 * with load, add 2.5 kg (5 kg above 60 kg) and drop to 8; otherwise one more rep per set
 * (two more for bodyweight work up to 20, then a harder variation); holds add 5 seconds.
 */
export function progressionHint(previous: LoggedExercise): { text: string; next: LoggedExercise } {
  const timed = previous.sets.some((set) => set.seconds !== null);
  if (timed) {
    const next = previous.sets.map((set) => ({
      ...set,
      seconds: Math.min(3600, (set.seconds ?? 0) + 5),
    }));
    return { text: 'Add 5 seconds to each hold', next: { ...previous, sets: next } };
  }
  const load = previous.sets.find((set) => set.loadKg)?.loadKg ?? null;
  const reps = previous.sets.map((set) => set.reps);
  if (load && reps.every((value) => value >= 12)) {
    const step = load >= 60 ? 5 : 2.5;
    const next = previous.sets.map((set) => ({
      ...set,
      reps: 8,
      loadKg: (set.loadKg ?? load) + step,
    }));
    return {
      text: `Every set hit 12: go to ${kg(load + step)} for sets of 8`,
      next: { ...previous, sets: next },
    };
  }
  if (!load && reps.every((value) => value >= 20))
    return { text: 'Every set hit 20: add load or a harder variation', next: previous };
  const add = load ? 1 : 2;
  const next = previous.sets.map((set) => ({ ...set, reps: Math.min(500, set.reps + add) }));
  return {
    text: `Add ${add} rep${add > 1 ? 's' : ''} to each set`,
    next: { ...previous, sets: next },
  };
}

// ---------- Reports ----------

export type LogbookSummary = {
  sessions: number;
  online: number;
  inStudio: number;
  minutes: number;
  kcal: number;
  sets: number;
  reps: number;
  /** Minutes of mobility work (the studio's focus). */
  mobilityMinutes: number;
  /** Most logged exercises, by sets. */
  top: { name: string; sets: number }[];
  weightAssumed: boolean;
};

/** Logged sessions rolled up for a report. Calories are estimates. */
export function logbookSummary(
  sessions: (LoggedSession & {
    mode?: string;
    minutes?: number | null;
    bodyweightKg?: number | null;
  })[],
  fallbackWeightKg?: number | null,
): LogbookSummary {
  const counts = new Map<string, number>();
  let minutes = 0;
  let kcal = 0;
  let sets = 0;
  let reps = 0;
  let mobility = 0;
  let assumed = false;
  for (const session of sessions) {
    const energy = sessionEnergy({
      exercises: session.exercises,
      minutes: session.minutes,
      weightKg: session.bodyweightKg ?? fallbackWeightKg,
    });
    minutes += energy.minutes;
    kcal += energy.kcal;
    assumed ||= energy.weightAssumed;
    for (const exercise of session.exercises) {
      counts.set(exercise.name, (counts.get(exercise.name) ?? 0) + exercise.sets.length);
      const group = groupOf(exercise.exercise, exercise.name);
      for (const set of exercise.sets) {
        sets += 1;
        reps += set.reps * (exercise.perSide ? 2 : 1);
        if (group === 'Mobility') mobility += setWorkSeconds(set, group, exercise.perSide) / 60;
      }
    }
  }
  return {
    sessions: sessions.length,
    online: sessions.filter((session) => session.mode === 'online').length,
    inStudio: sessions.filter((session) => session.mode !== 'online').length,
    minutes,
    kcal,
    sets,
    reps,
    mobilityMinutes: Math.round(mobility),
    top: [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 3)
      .map(([name, count]) => ({ name, sets: count })),
    weightAssumed: assumed,
  };
}
