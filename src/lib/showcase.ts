/**
 * Landing-page showcase managed by studio admins: coaches, monthly achievers, monthly
 * challenges, the landing videos (celebrity sessions, member stories, squad life), the "Who we
 * are" photos, written testimonials and celebrity portraits, each with an optional photo. Pure helpers (validation, row mapping and the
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
  studioGallery,
  type GalleryShot,
  type GallerySource,
} from './landing-content';
import { landingVideos, type LandingVideo, type VideoKind } from './landing-videos';

export const SHOWCASE_KINDS = [
  'coach',
  'achiever',
  'challenge',
  'video',
  'gallery',
  'testimonial',
  'celebrity',
] as const;
export type ShowcaseKind = (typeof SHOWCASE_KINDS)[number];

/** Uploaded images: browser-resized WebP or JPEG, at most this many bytes. */
export const SHOWCASE_IMAGE_MAX_BYTES = 450_000;
export const SHOWCASE_IMAGE_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;
/** Entries per kind and studio. */
export const SHOWCASE_MAX_ENTRIES = 60;

export const VIDEO_SECTIONS: VideoKind[] = ['star', 'story', 'challenge', 'award', 'squad'];
export const GALLERY_SOURCES: GallerySource[] = [
  'studio',
  'instagram',
  'facebook',
  'google',
  'maps',
];
/** Built-in landing clips an admin can pick by id (files in public/videos/). */
export const LIBRARY_VIDEO_IDS = new Set(landingVideos.map((video) => video.id));
/** Built-in "Who we are" photos an admin can keep (files under public/). */
export const LIBRARY_GALLERY_SRCS = new Set(studioGallery.map((shot) => shot.src));

/** A direct https link to a video file another host serves (no spaces, quotes or brackets). */
export function isVideoUrl(value: string) {
  if (!/^https:\/\/[^\s"'<>()]+$/i.test(value)) return false;
  try {
    return new URL(value).protocol === 'https:';
  } catch {
    return false;
  }
}

/** "1:26" or "86" → 86 seconds; anything else → 0 (unknown). */
export function parseDuration(value: string) {
  const text = value.trim();
  const clock = /^(\d{1,3}):([0-5]\d)$/.exec(text);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  return /^\d{1,5}$/.test(text) ? Number(text) : 0;
}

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
    extra: text(400).default(''),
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
  .strict()
  .superRefine((entry, ctx) => {
    const issue = (path: string, message: string) =>
      ctx.addIssue({ code: 'custom', path: [path], message });
    if (entry.kind === 'video') {
      if (!(VIDEO_SECTIONS as string[]).includes(entry.role))
        issue('role', 'Choose where the video shows.');
      if (LIBRARY_VIDEO_IDS.has(entry.extra)) return;
      if (!isVideoUrl(entry.extra))
        issue('extra', 'Pick a studio clip or paste an https link to an MP4 or WebM file.');
      else if (!entry.imageId) issue('imageId', 'Upload a cover photo for a linked video.');
    } else if (entry.extra.length > 120) {
      issue('extra', 'Keep this under 120 characters.');
    }
    if (entry.kind === 'gallery') {
      if (entry.role && !(GALLERY_SOURCES as string[]).includes(entry.role))
        issue('role', 'Choose where the photo came from.');
      if (!entry.imageId && !LIBRARY_GALLERY_SRCS.has(entry.extra))
        issue('imageId', 'Upload the photo.');
      if (entry.metric && !/^\d{1,3}% \d{1,3}%$/.test(entry.metric))
        issue('metric', 'Use a focus point like 50% 30%.');
    }
    if (entry.kind === 'testimonial' && !entry.body) issue('body', 'Add what they said.');
    if (entry.kind === 'celebrity' && !entry.imageId) issue('imageId', 'Upload a photo.');
  });

export const showcaseCommandSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('save'), entry: showcaseEntrySchema }).strict(),
  z.object({ action: z.literal('remove'), id }).strict(),
  z.object({ action: z.literal('move'), id, direction: z.enum(['up', 'down']) }).strict(),
  z.object({ action: z.literal('publish'), id, published: z.boolean() }).strict(),
  /** Copies the built-in videos or photos into the Showcase, so the admin can edit them. */
  z.object({ action: z.literal('import'), kind: z.enum(['video', 'gallery']) }).strict(),
]);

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

/** A landing video from an admin entry: a built-in clip by id or a linked file. */
export function videoFromEntry(entry: ShowcaseEntry): LandingVideo | null {
  const kind = (VIDEO_SECTIONS as string[]).includes(entry.role) ? (entry.role as VideoKind) : null;
  if (!kind) return null;
  const library = landingVideos.find((video) => video.id === entry.extra);
  const poster = entry.imageId ? showcaseImageUrl(entry.imageId) : undefined;
  const seconds = parseDuration(entry.metric) || library?.seconds || 0;
  const landscape =
    entry.tags.includes('landscape') || (!entry.tags.length && !!library?.landscape);
  if (library)
    return {
      ...library,
      id: library.id,
      key: entry.id,
      kind,
      title: entry.name,
      caption: entry.body,
      seconds,
      landscape,
      ...(poster ? { poster } : {}),
    };
  if (!isVideoUrl(entry.extra) || !poster) return null;
  return {
    id: entry.id,
    key: entry.id,
    kind,
    title: entry.name,
    caption: entry.body,
    seconds,
    landscape,
    src: entry.extra,
    poster,
    preview: null,
  };
}

export function galleryFromEntry(entry: ShowcaseEntry): GalleryShot | null {
  const src = entry.imageId
    ? showcaseImageUrl(entry.imageId)
    : LIBRARY_GALLERY_SRCS.has(entry.extra)
      ? entry.extra
      : null;
  if (!src) return null;
  return {
    src,
    alt: entry.body || entry.name,
    caption: entry.name,
    source: (GALLERY_SOURCES as string[]).includes(entry.role)
      ? (entry.role as GallerySource)
      : 'studio',
    ...(entry.metric ? { focus: entry.metric } : {}),
  };
}

export type Testimonial = {
  id: string;
  name: string;
  /** Where or how they train, e.g. "Online · London". */
  detail: string;
  quote: string;
  /** The headline result, e.g. "−12 kg in 16 weeks". */
  result: string;
  program: string;
  photo?: string;
  instagram?: string;
};

export function testimonialFromEntry(entry: ShowcaseEntry): Testimonial {
  return {
    id: entry.id,
    name: entry.name,
    detail: entry.role,
    quote: entry.body,
    result: entry.metric,
    program: entry.extra,
    photo: entry.imageId ? showcaseImageUrl(entry.imageId) : undefined,
    instagram: entry.instagram || undefined,
  };
}

export type Celebrity = {
  id: string;
  name: string;
  role: string;
  note: string;
  photo: string;
  instagram?: string;
};

export function celebrityFromEntry(entry: ShowcaseEntry): Celebrity | null {
  if (!entry.imageId) return null;
  return {
    id: entry.id,
    name: entry.name,
    role: entry.role,
    note: entry.body,
    photo: showcaseImageUrl(entry.imageId),
    instagram: entry.instagram || undefined,
  };
}

/** The landing's three video rails. */
export type VideoGroup = 'star' | 'story' | 'squad';
export const VIDEO_GROUP: Record<VideoKind, VideoGroup> = {
  star: 'star',
  story: 'story',
  challenge: 'squad',
  award: 'squad',
  squad: 'squad',
};

/** The built-in videos as Showcase entries, for the "start from current videos" import. */
export function builtInVideoEntries() {
  return landingVideos.map((video) => ({
    kind: 'video' as const,
    name: video.title,
    role: video.kind,
    body: video.caption,
    extra: video.id,
    metric: `${Math.floor(video.seconds / 60)}:${String(video.seconds % 60).padStart(2, '0')}`,
    tags: video.landscape ? ['landscape'] : [],
  }));
}

export function builtInGalleryEntries() {
  return studioGallery.map((shot) => ({
    kind: 'gallery' as const,
    name: shot.caption,
    role: shot.source,
    body: shot.alt,
    extra: shot.src,
    metric: shot.focus ?? '',
    tags: [] as string[],
  }));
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
  /** Landing videos per rail; a rail the admin has configured replaces the built-in clips. */
  videos: Record<VideoGroup, LandingVideo[]>;
  /** "Who we are" photos. */
  gallery: GalleryShot[];
  /** Written testimonials (none until the admin adds them). */
  testimonials: Testimonial[];
  /** Celebrity portraits for the celebrity band (none until the admin adds them). */
  celebrities: Celebrity[];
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

export function teamProfiles(
  entries: Pick<ShowcaseEntry, 'id' | 'name' | 'role' | 'tags' | 'published' | 'kind'>[],
) {
  return [
    ...entries
      .filter((e) => e.kind === 'coach')
      .map((e) => ({
        key: 'entry:' + e.id,
        name: e.name,
        role: e.role,
        specialty: e.tags.join(', '),
        published: e.published,
      })),
    ...missingBuiltInCoaches(entries).map((c) => ({
      key: 'builtin:' + c.id,
      name: c.name,
      role: c.title,
      specialty: c.specialties.join(', '),
      published: true,
    })),
  ];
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

  const videoEntries = published.filter((entry) => entry.kind === 'video');
  const videos = {} as Record<VideoGroup, LandingVideo[]>;
  for (const group of ['star', 'story', 'squad'] as VideoGroup[]) {
    const mine = videoEntries
      .map(videoFromEntry)
      .filter((video): video is LandingVideo => !!video && VIDEO_GROUP[video.kind] === group);
    videos[group] = mine.length
      ? mine
      : landingVideos.filter((video) => VIDEO_GROUP[video.kind] === group);
  }
  const galleryShots = published
    .filter((entry) => entry.kind === 'gallery')
    .map(galleryFromEntry)
    .filter((shot): shot is GalleryShot => !!shot);
  const testimonials = published
    .filter((entry) => entry.kind === 'testimonial' && entry.body)
    .map(testimonialFromEntry);
  const celebrities = published
    .filter((entry) => entry.kind === 'celebrity')
    .map(celebrityFromEntry)
    .filter((celebrity): celebrity is Celebrity => !!celebrity);

  return {
    videos,
    gallery: galleryShots.length ? galleryShots : studioGallery,
    testimonials,
    celebrities,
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
      video: videoEntries.length > 0,
      gallery: galleryShots.length > 0,
      testimonial: testimonials.length > 0,
      celebrity: celebrities.length > 0,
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
