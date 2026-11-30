/**
 * Landing-page showcase managed by studio admins: coaches, monthly achievers and monthly
 * challenges, each with an optional photo. Pure helpers (validation, row mapping and the
 * public selection with built-in fallbacks) so the API, the admin screen and the landing
 * page agree, and so they can be unit tested without a database.
 */
import { z } from 'zod';
import {
  achievers as fallbackAchievers,
  allCoaches as fallbackCoaches,
  coaches as builtInCoaches,
  monthlyChallenges,
  type Achiever,
  type CoachProfile,
  type MonthlyChallenge,
} from './landing-content';

export const SHOWCASE_KINDS = ['coach', 'achiever', 'challenge'] as const;
export type ShowcaseKind = (typeof SHOWCASE_KINDS)[number];

/** Uploaded images: browser-resized WebP or JPEG, at most this many bytes. */
export const SHOWCASE_IMAGE_MAX_BYTES = 450_000;
export const SHOWCASE_IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
/** Entries per kind and studio. */
export const SHOWCASE_MAX_ENTRIES = 60;

const id = z.string().min(1).max(40);
const text = (max: number) => z.string().trim().max(max);

export const showcaseEntrySchema = z
  .object({
    id: id.optional(),
    kind: z.enum(SHOWCASE_KINDS),
    name: z.string().trim().min(1, 'Add a name or title.').max(80),
    role: text(80).default(''),
    body: text(600).default(''),
    metric: text(60).default(''),
    extra: text(120).default(''),
    tags: z.array(z.string().trim().min(1).max(40)).max(6).default([]),
    instagram: z
      .string()
      .trim()
      .max(40)
      .transform((value) => value.replace(/^@/, ''))
      .refine(
        (value) => /^[A-Za-z0-9._]*$/.test(value),
        'Use an Instagram handle like geezsquad2.0.',
      )
      .default(''),
    month: z
      .string()
      .regex(/^(\d{4}-(0[1-9]|1[0-2]))?$/, 'Choose a month.')
      .default(''),
    imageId: id.nullable().default(null),
    published: z.boolean().default(true),
  })
  .strict();
export type ShowcaseEntryInput = z.infer<typeof showcaseEntrySchema>;

export const showcaseCommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), entry: showcaseEntrySchema }).strict(),
  z.object({ action: z.literal('remove'), id }).strict(),
  z.object({ action: z.literal('move'), id, direction: z.enum(['up', 'down']) }).strict(),
  z.object({ action: z.literal('publish'), id, published: z.boolean() }).strict(),
]);
export type ShowcaseCommand = z.infer<typeof showcaseCommandSchema>;

/** A stored entry as the API returns it. */
export type ShowcaseEntry = {
  id: string;
  kind: ShowcaseKind;
  name: string;
  role: string;
  body: string;
  metric: string;
  extra: string;
  tags: string[];
  instagram: string;
  month: string;
  imageId: string | null;
  position: number;
  published: boolean;
  updatedAt: string;
};

export type ShowcaseRow = Omit<ShowcaseEntry, 'tags' | 'kind' | 'updatedAt'> & {
  kind: string;
  tags: string;
  updatedAt: Date | string;
};

export const joinTags = (tags: string[]) => tags.join('\n');
export const splitTags = (tags: string) =>
  tags
    .split('\n')
    .map((tag) => tag.trim())
    .filter(Boolean);

export function toShowcaseEntry(row: ShowcaseRow): ShowcaseEntry {
  return {
    ...row,
    kind: (SHOWCASE_KINDS as readonly string[]).includes(row.kind)
      ? (row.kind as ShowcaseKind)
      : 'coach',
    tags: splitTags(row.tags),
    updatedAt: typeof row.updatedAt === 'string' ? row.updatedAt : row.updatedAt.toISOString(),
  };
}

export const showcaseImageUrl = (imageId: string) => `/api/showcase/images/${imageId}`;

export function coachFromEntry(entry: ShowcaseEntry): CoachProfile {
  return {
    id: entry.id,
    name: entry.name,
    title: entry.role,
    bio: entry.body,
    specialties: entry.tags,
    stats: [
      entry.metric ? { label: 'Experience', value: entry.metric } : null,
      entry.extra ? { label: 'Credentials', value: entry.extra } : null,
    ].filter((stat): stat is { label: string; value: string } => !!stat),
    photo: entry.imageId ? showcaseImageUrl(entry.imageId) : undefined,
    instagram: entry.instagram || undefined,
    featured: entry.position === 0,
  };
}

export function achieverFromEntry(entry: ShowcaseEntry): Achiever {
  return {
    id: entry.id,
    name: entry.name,
    title: entry.role || 'Achiever of the month',
    highlight: entry.body,
    metric: entry.metric,
    photo: entry.imageId ? showcaseImageUrl(entry.imageId) : undefined,
    month: entry.month || undefined,
  };
}

export function challengeFromEntry(entry: ShowcaseEntry): MonthlyChallenge {
  return {
    id: entry.id,
    title: entry.name,
    tagline: entry.role,
    goal: entry.metric || entry.body,
    dailyTarget: entry.extra,
    drills: entry.tags,
    kind: 'mobility',
    photo: entry.imageId ? showcaseImageUrl(entry.imageId) : undefined,
    month: entry.month || undefined,
  };
}

export type PublicShowcase = {
  coaches: CoachProfile[];
  achievers: Achiever[];
  /** This month's challenge (admin-scheduled, evergreen, or the built-in calendar). */
  challenge: MonthlyChallenge;
  /** Next month's challenge when one is known, for a "coming next" teaser. */
  nextChallenge: MonthlyChallenge | null;
  /** Month the achievers belong to (YYYY-MM), when the admin dated them. */
  achieversMonth: string | null;
  /** Whether each section came from the admin rather than the built-in fallback. */
  configured: Record<ShowcaseKind, boolean>;
};

/** YYYY-MM for a date in the studio's time zone (India has no daylight saving). */
export function studioMonth(now: Date) {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return `${ist.getUTCFullYear()}-${String(ist.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function nextMonth(month: string) {
  const [year, value] = month.split('-').map(Number);
  return value === 12 ? `${year + 1}-01` : `${year}-${String(value + 1).padStart(2, '0')}`;
}

/** Coach names compare without case or extra spaces ("Hari  Vignesh" = "hari vignesh"). */
export function coachKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * The real built-in coaches (never the mockups) that have no Showcase entry under their name,
 * published or not. The admin's list leads and these follow, so a coach added to the roster
 * in code appears before the admin copies them; an unpublished entry hides a coach.
 */
export function missingBuiltInCoaches(entries: Pick<ShowcaseEntry, 'kind' | 'name'>[]) {
  const named = new Set(
    entries.filter((entry) => entry.kind === 'coach').map((entry) => coachKey(entry.name)),
  );
  return builtInCoaches.filter((coach) => !coach.sample && !named.has(coachKey(coach.name)));
}

/**
 * The public view: published entries only, ordered by the admin, with the built-in content
 * for any section the admin has not configured. Configured coaches are followed by the real
 * built-in coaches the admin has not added yet. Pass every entry (published or not): only
 * published ones are shown, and unpublished coach entries hide their built-in namesake.
 */
export function publicShowcase(entries: ShowcaseEntry[], now: Date): PublicShowcase {
  const published = entries
    .filter((entry) => entry.published)
    .sort((a, b) => a.position - b.position || a.updatedAt.localeCompare(b.updatedAt));
  const month = studioMonth(now);
  const monthIndex = Number(month.slice(5)) - 1;
  const coachEntries = published.filter((entry) => entry.kind === 'coach');
  const achieverEntries = published.filter((entry) => entry.kind === 'achiever');
  const challengeEntries = published.filter((entry) => entry.kind === 'challenge');

  // Achievers: this month's, otherwise the most recent earlier month, otherwise undated ones.
  const datedMonths = [...new Set(achieverEntries.map((entry) => entry.month).filter(Boolean))]
    .filter((value) => value <= month)
    .sort()
    .reverse();
  const achieversMonth = datedMonths[0] ?? null;
  const chosenAchievers = achieversMonth
    ? achieverEntries.filter((entry) => entry.month === achieversMonth)
    : achieverEntries.filter((entry) => !entry.month);

  const scheduled = (value: string) => challengeEntries.find((entry) => entry.month === value);
  const evergreen = challengeEntries.find((entry) => !entry.month);
  const current = scheduled(month) ?? evergreen;
  const upcoming = scheduled(nextMonth(month));

  return {
    coaches: coachEntries.length
      ? [
          ...coachEntries.map(coachFromEntry),
          ...missingBuiltInCoaches(entries).map((coach) => ({ ...coach, featured: false })),
        ]
      : fallbackCoaches,
    achievers: chosenAchievers.length ? chosenAchievers.map(achieverFromEntry) : fallbackAchievers,
    achieversMonth: chosenAchievers.length ? achieversMonth : null,
    challenge: current ? challengeFromEntry(current) : monthlyChallenges[monthIndex],
    nextChallenge: upcoming
      ? challengeFromEntry(upcoming)
      : challengeEntries.length
        ? null
        : monthlyChallenges[(monthIndex + 1) % 12],
    configured: {
      coach: coachEntries.length > 0,
      achiever: chosenAchievers.length > 0,
      challenge: !!current,
    },
  };
}

/** Image bytes must match their declared type (magic numbers), whatever the header says. */
export function sniffImageType(bytes: Uint8Array): (typeof SHOWCASE_IMAGE_TYPES)[number] | null {
  if (bytes.length > 12) {
    if (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    )
      return 'image/webp';
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
      return 'image/png';
  }
  return null;
}
