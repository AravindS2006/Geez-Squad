/**
 * In-studio (offline) coaching: the Geez mobility screen, coach-logged floor sessions, the
 * front-desk check-in code and the attendance calendar. Pure helpers shared by the API,
 * the coach's Studio floor screen and the trainee's profile.
 */
import { z } from 'zod';

/** Six coach-scored tests, each 0–3 (0 means it hurt, so the coach stops and refers). */
export const MOBILITY_TESTS = [
  {
    id: 'deepSquat',
    name: 'Deep squat',
    area: 'Ankles & hips',
    levels: ['Pain', 'Above parallel', 'Below parallel, heels lift', 'Full depth, heels down'],
  },
  {
    id: 'toeTouch',
    name: 'Toe touch',
    area: 'Hamstrings',
    levels: ['Pain', 'Hands reach the shins', 'Fingertips to the floor', 'Palms flat'],
  },
  {
    id: 'shoulderReach',
    name: 'Shoulder reach',
    area: 'Shoulders',
    levels: ['Pain', 'More than a hand apart', 'Within a hand', 'Fists overlap'],
  },
  {
    id: 'hipSwitch',
    name: '90/90 hip switch',
    area: 'Hip rotation',
    levels: ['Pain', 'Cannot sit tall', 'Switches with hands', 'Switches hands-free'],
  },
  {
    id: 'ankleWall',
    name: 'Knee to wall',
    area: 'Ankles',
    levels: ['Pain', 'Under 8 cm', '8–12 cm', '12 cm or more'],
  },
  {
    id: 'thoracic',
    name: 'Thoracic rotation',
    area: 'Upper back',
    levels: ['Pain', 'Under 30°', '30–50°', '50° or more'],
  },
] as const;
export type MobilityTestId = (typeof MOBILITY_TESTS)[number]['id'];
export type MobilityScores = Record<MobilityTestId, number>;

const score = z.number().int().min(0).max(3);
const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Choose a valid date.');
const memberId = z.string().min(1).max(100);

export const mobilityScoresSchema = z
  .object(
    Object.fromEntries(MOBILITY_TESTS.map((test) => [test.id, score])) as Record<
      MobilityTestId,
      typeof score
    >,
  )
  .strict();

/** The Geez mobility score: the six tests as a percentage (0–100). */
export function mobilityScore(scores: MobilityScores) {
  const total = MOBILITY_TESTS.reduce((sum, test) => sum + (scores[test.id] ?? 0), 0);
  return Math.round((total / (MOBILITY_TESTS.length * 3)) * 100);
}

export function mobilityBand(total: number) {
  if (total >= 85) return { label: 'Elite', tone: 'elite' as const };
  if (total >= 65) return { label: 'Mobile', tone: 'good' as const };
  if (total >= 40) return { label: 'Developing', tone: 'fair' as const };
  return { label: 'Restricted', tone: 'low' as const };
}

/** The weakest areas first (lowest score), for "focus next" suggestions. */
export function mobilityFocus(scores: MobilityScores, count = 2) {
  return [...MOBILITY_TESTS]
    .sort((a, b) => (scores[a.id] ?? 0) - (scores[b.id] ?? 0))
    .filter((test) => (scores[test.id] ?? 0) < 3)
    .slice(0, count);
}

export function parseMobilityScores(value: unknown): MobilityScores | null {
  const parsed = mobilityScoresSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

const setSchema = z
  .object({
    reps: z.number().int().min(0).max(500),
    loadKg: z.number().min(0).max(500).nullable().default(null),
    seconds: z.number().int().min(0).max(3600).nullable().default(null),
  })
  .strict();
export const floorExerciseSchema = z
  .object({
    exercise: z.string().trim().min(1).max(40),
    name: z.string().trim().min(1).max(60),
    sets: z.array(setSchema).min(1).max(12),
    /** Each set was done on both sides (mobility drills, single-leg work). */
    perSide: z.boolean().optional(),
  })
  .strict();
export type FloorExercise = z.infer<typeof floorExerciseSchema>;

export const FLOOR_FOCUS = ['Mobility', 'Strength', 'Conditioning', 'Recovery', 'Assessment'];
export const LOGBOOK_MODES = ['studio', 'online'] as const;
export type LogbookMode = (typeof LOGBOOK_MODES)[number];

export const studioFloorCommandSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('assess'),
      memberId,
      assessedOn: date,
      scores: mobilityScoresSchema,
      note: z.string().trim().max(1000).default(''),
    })
    .strict(),
  z
    .object({
      action: z.literal('session'),
      /** Client-generated, so a retried save updates the same session. */
      id: z.string().regex(/^[A-Za-z0-9_-]{8,40}$/),
      memberId,
      date,
      startedAt: z.string().datetime(),
      endedAt: z.string().datetime().nullable().default(null),
      focus: z.string().trim().max(40).default(''),
      exercises: z.array(floorExerciseSchema).max(20),
      energy: z.number().int().min(1).max(5).nullable().default(null),
      note: z.string().trim().max(1000).default(''),
      /** Online sessions (video call, phone, WhatsApp) are not studio visits. */
      mode: z.enum(LOGBOOK_MODES).default('studio'),
      bodyweightKg: z.number().min(25).max(300).nullable().default(null),
    })
    .strict(),
  z
    .object({
      action: z.literal('meal'),
      memberId,
      /** Client-generated, so a retried save updates the same entry. */
      id: z.uuid(),
      date,
      meal: z.enum(['Breakfast', 'Lunch', 'Dinner', 'Snack', 'Water']),
      description: z.string().trim().min(1).max(500),
      calories: z.number().int().min(0).max(20000).nullable(),
      protein: z.number().min(0).max(1000).nullable(),
      carbs: z.number().min(0).max(2000).nullable(),
      fat: z.number().min(0).max(1000).nullable(),
      waterMl: z.number().int().min(0).max(20000).default(0),
    })
    .strict(),
  z.object({ action: z.literal('removeMeal'), memberId, id: z.uuid() }).strict(),
]);

export const studioCheckInSchema = z
  .object({ code: z.string().regex(/^\d{4}$/, 'Enter the 4-digit code from the front desk.') })
  .strict();

/** Totals for a floor session: sets, reps and volume (kg × reps). */
export function floorTotals(exercises: FloorExercise[]) {
  let sets = 0;
  let reps = 0;
  let volume = 0;
  for (const exercise of exercises)
    for (const set of exercise.sets) {
      sets += 1;
      reps += set.reps;
      volume += (set.loadKg ?? 0) * set.reps;
    }
  return { sets, reps, volume: Math.round(volume) };
}

/** The studio's calendar day (IST) for an instant. */
export function studioDay(now: Date) {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

export type CalendarKind = 'visit' | 'session' | 'checkin' | 'workout' | 'assessment';
export type CalendarDay = { date: string; kinds: CalendarKind[] };

/** Merge dated activity into one entry per day, newest first. */
export function calendarDays(events: { date: string; kind: CalendarKind }[]): CalendarDay[] {
  const days = new Map<string, Set<CalendarKind>>();
  for (const event of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(event.date)) continue;
    const set = days.get(event.date) ?? new Set<CalendarKind>();
    set.add(event.kind);
    days.set(event.date, set);
  }
  return [...days.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([day, kinds]) => ({ date: day, kinds: [...kinds] }));
}

/** Consecutive active days ending today or yesterday (a rest day today keeps the streak). */
export function activeStreak(days: string[], today: string) {
  const set = new Set(days);
  const step = (value: string, delta: number) => {
    const next = new Date(`${value}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + delta);
    return next.toISOString().slice(0, 10);
  };
  let cursor = set.has(today) ? today : step(today, -1);
  let streak = 0;
  while (set.has(cursor)) {
    streak += 1;
    cursor = step(cursor, -1);
  }
  return streak;
}
