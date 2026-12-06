import { describe, expect, it } from 'vitest';
import {
  coachKey,
  nextMonth,
  publicShowcase,
  showcaseCommandSchema,
  showcaseEntrySchema,
  sniffImageType,
  studioMonth,
  builtInGalleryEntries,
  builtInVideoEntries,
  type ShowcaseEntry,
} from '@/lib/showcase';
import { allCoaches, coaches, monthlyChallenges, studioGallery } from '@/lib/landing-content';
import { landingVideos, posterSrc, previewSrc, videoSrc } from '@/lib/landing-videos';

const entry = (overrides: Partial<ShowcaseEntry>): ShowcaseEntry => ({
  id: overrides.id ?? Math.random().toString(36).slice(2),
  kind: 'coach',
  name: 'Coach',
  role: '',
  body: '',
  metric: '',
  extra: '',
  tags: [],
  instagram: '',
  month: '',
  imageId: null,
  position: 0,
  published: true,
  updatedAt: '2026-11-01T00:00:00.000Z',
  ...overrides,
});

describe('showcase validation', () => {
  it('normalises Instagram handles and rejects unsafe ones', () => {
    const parsed = showcaseEntrySchema.parse({
      kind: 'coach',
      name: ' Nandha ',
      instagram: '@geez.squad_2',
    });
    expect(parsed.name).toBe('Nandha');
    expect(parsed.instagram).toBe('geez.squad_2');
    expect(() =>
      showcaseEntrySchema.parse({ kind: 'coach', name: 'X', instagram: 'javascript:alert(1)' }),
    ).toThrow();
  });
  it('bounds months, tags and unknown fields', () => {
    expect(() =>
      showcaseEntrySchema.parse({ kind: 'achiever', name: 'A', month: '2026-13' }),
    ).toThrow();
    expect(() =>
      showcaseEntrySchema.parse({ kind: 'coach', name: 'A', tags: Array(7).fill('x') }),
    ).toThrow();
    expect(() =>
      showcaseEntrySchema.parse({ kind: 'coach', name: 'A', studioId: 'other' }),
    ).toThrow();
    expect(() =>
      showcaseCommandSchema.parse({ action: 'move', id: 'a', direction: 'left' }),
    ).toThrow();
  });
});

describe('public showcase selection', () => {
  const now = new Date('2026-11-30T05:00:00Z');
  it('falls back to the built-in content when nothing is configured', () => {
    const view = publicShowcase([], now);
    expect(view.coaches).toBe(allCoaches);
    // The real coaches lead; mockups fill the roster up to 20 and are marked as samples.
    expect(view.coaches.slice(0, coaches.length)).toEqual(coaches);
    expect(view.coaches.length).toBeGreaterThanOrEqual(20);
    expect(view.coaches.slice(coaches.length).every((coach) => coach.sample)).toBe(true);
    expect(view.challenge).toBe(monthlyChallenges[10]);
    expect(view.nextChallenge).toBe(monthlyChallenges[11]);
    expect(view.configured).toEqual({
      coach: false,
      achiever: false,
      challenge: false,
      video: false,
      gallery: false,
      testimonial: false,
      celebrity: false,
    });
    // Built-in videos and photos fill the page; testimonials and celebrities wait for the admin.
    expect(view.videos.star.map((video) => video.id)).toEqual(
      landingVideos.filter((video) => video.kind === 'star').map((video) => video.id),
    );
    expect(view.gallery).toBe(studioGallery);
    expect(view.testimonials).toEqual([]);
    expect(view.celebrities).toEqual([]);
  });
  it('shows only published entries in the admin’s order, the first coach as spotlight', () => {
    const view = publicShowcase(
      [
        entry({ name: 'Second', position: 1 }),
        entry({ name: 'First', position: 0, imageId: 'img1', metric: '9 years' }),
        entry({ name: 'Draft', position: 2, published: false }),
      ],
      now,
    );
    // The admin's coaches lead; built-in real coaches not yet added follow, never featured.
    expect(view.coaches.slice(0, 2).map((coach) => coach.name)).toEqual(['First', 'Second']);
    expect(view.coaches.slice(2).map((coach) => coach.name)).toEqual(
      coaches.filter((coach) => !coach.sample).map((coach) => coach.name),
    );
    expect(view.coaches.slice(2).some((coach) => coach.featured || coach.sample)).toBe(false);
    expect(view.coaches[0].featured).toBe(true);
    expect(view.coaches[0].photo).toBe('/api/showcase/images/img1');
    expect(view.coaches[0].stats).toEqual([{ label: 'Experience', value: '9 years' }]);
  });
  it('does not repeat a built-in coach the admin added, and an unpublished entry hides one', () => {
    const [first, second] = coaches;
    const view = publicShowcase(
      [
        entry({ name: ` ${first.name.toUpperCase()} `, position: 0 }),
        entry({ name: second.name, position: 1, published: false }),
      ],
      now,
    );
    const names = view.coaches.map((coach) => coach.name);
    expect(names.filter((name) => coachKey(name) === coachKey(first.name))).toHaveLength(1);
    expect(names).not.toContain(second.name);
    expect(view.coaches.every((coach) => !coach.sample)).toBe(true);
  });
  it('picks this month’s achievers, else the most recent earlier month, never a future one', () => {
    const achievers = [
      entry({ kind: 'achiever', name: 'Oct', month: '2026-10' }),
      entry({ kind: 'achiever', name: 'Sep', month: '2026-09' }),
      entry({ kind: 'achiever', name: 'Dec', month: '2026-12' }),
    ];
    const view = publicShowcase(achievers, now);
    expect(view.achievers.map((person) => person.name)).toEqual(['Oct']);
    expect(view.achieversMonth).toBe('2026-10');
  });
  it('prefers a challenge scheduled for this month over an evergreen one', () => {
    const view = publicShowcase(
      [
        entry({ kind: 'challenge', name: 'Evergreen' }),
        entry({ kind: 'challenge', name: 'November', month: '2026-11' }),
        entry({ kind: 'challenge', name: 'December', month: '2026-12' }),
      ],
      now,
    );
    expect(view.challenge.title).toBe('November');
    expect(view.nextChallenge?.title).toBe('December');
    expect(
      publicShowcase([entry({ kind: 'challenge', name: 'Evergreen' })], now).challenge.title,
    ).toBe('Evergreen');
  });
  it('uses the studio’s (IST) month at the turn of the month', () => {
    expect(studioMonth(new Date('2026-11-30T19:00:00Z'))).toBe('2026-12');
    expect(nextMonth('2026-12')).toBe('2027-01');
  });
});

describe('image sniffing', () => {
  it('recognises WebP, JPEG and PNG by their bytes, not their name', () => {
    const webp = new Uint8Array([...Buffer.from('RIFF'), 0, 0, 0, 0, ...Buffer.from('WEBPVP8 ')]);
    expect(sniffImageType(webp)).toBe('image/webp');
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, ...Array(12).fill(0)]))).toBe(
      'image/jpeg',
    );
    expect(sniffImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, ...Array(12).fill(0)]))).toBe(
      'image/png',
    );
    expect(sniffImageType(new TextEncoder().encode('<svg onload=alert(1)></svg>'))).toBeNull();
  });
});

describe('admin-managed videos, photos, testimonials and celebrities', () => {
  const now = new Date('2026-11-15T06:00:00Z');
  it('validates video sources: a studio clip, or an https file with a cover photo', () => {
    const base = { kind: 'video', name: 'Session', role: 'star' } as const;
    expect(showcaseEntrySchema.parse({ ...base, extra: 'star-deepa-balu' }).extra).toBe(
      'star-deepa-balu',
    );
    expect(() => showcaseEntrySchema.parse({ ...base, extra: 'not-a-clip' })).toThrow();
    expect(() =>
      showcaseEntrySchema.parse({ ...base, extra: 'https://cdn.example.test/a.mp4' }),
    ).toThrow(/cover/);
    expect(() =>
      showcaseEntrySchema.parse({
        ...base,
        extra: 'http://cdn.example.test/a.mp4',
        imageId: 'img1',
      }),
    ).toThrow();
    expect(() =>
      showcaseEntrySchema.parse({ ...base, extra: 'javascript:alert(1)', imageId: 'img1' }),
    ).toThrow();
    expect(() =>
      showcaseEntrySchema.parse({ ...base, role: 'elsewhere', extra: 'star-deepa-balu' }),
    ).toThrow();
    expect(
      showcaseEntrySchema.parse({
        ...base,
        extra: 'https://cdn.example.test/a.mp4',
        imageId: 'img1',
      }),
    ).toBeTruthy();
  });
  it('requires a photo for gallery and celebrity entries and words for a testimonial', () => {
    expect(() => showcaseEntrySchema.parse({ kind: 'gallery', name: 'Floor' })).toThrow();
    expect(
      showcaseEntrySchema.parse({ kind: 'gallery', name: 'Floor', extra: studioGallery[0].src }),
    ).toBeTruthy();
    expect(() => showcaseEntrySchema.parse({ kind: 'celebrity', name: 'Star' })).toThrow();
    expect(() => showcaseEntrySchema.parse({ kind: 'testimonial', name: 'Asha' })).toThrow();
    expect(() =>
      showcaseEntrySchema.parse({ kind: 'coach', name: 'A', extra: 'x'.repeat(121) }),
    ).toThrow();
  });
  it('replaces only the rails the admin configured, in the admin order', () => {
    const view = publicShowcase(
      [
        entry({ kind: 'video', role: 'story', extra: 'story-arun', name: 'Arun', position: 1 }),
        entry({
          kind: 'video',
          role: 'story',
          extra: 'https://cdn.example.test/new.mp4',
          imageId: 'poster1',
          name: 'New story',
          body: 'Online from Dubai',
          metric: '1:05',
          position: 0,
        }),
        entry({ kind: 'video', role: 'story', extra: 'story-shyam', published: false }),
      ],
      now,
    );
    expect(view.videos.story.map((video) => video.title)).toEqual(['New story', 'Arun']);
    const linked = view.videos.story[0];
    expect(videoSrc(linked)).toBe('https://cdn.example.test/new.mp4');
    expect(posterSrc(linked)).toBe('/api/showcase/images/poster1');
    expect(previewSrc(linked)).toBeNull();
    expect(linked.seconds).toBe(65);
    // A studio clip keeps its own files.
    expect(videoSrc(view.videos.story[1])).toBe('/videos/story-arun.mp4');
    // Untouched rails keep the built-in clips.
    expect(view.videos.star.length).toBe(
      landingVideos.filter((video) => video.kind === 'star').length,
    );
    expect(view.configured.video).toBe(true);
  });
  it('maps photos, testimonials and celebrities', () => {
    const view = publicShowcase(
      [
        entry({
          kind: 'gallery',
          name: 'Floor',
          imageId: 'p1',
          role: 'instagram',
          metric: '50% 20%',
        }),
        entry({ kind: 'testimonial', name: 'Asha', body: 'Best coaches.', metric: '−8 kg' }),
        entry({ kind: 'testimonial', name: 'Empty', body: '' }),
        entry({ kind: 'celebrity', name: 'Star', imageId: 'c1', role: 'Actor' }),
      ],
      now,
    );
    expect(view.gallery).toEqual([
      {
        src: '/api/showcase/images/p1',
        alt: 'Floor',
        caption: 'Floor',
        source: 'instagram',
        focus: '50% 20%',
      },
    ]);
    expect(view.testimonials.map((item) => item.name)).toEqual(['Asha']);
    expect(view.celebrities[0]).toMatchObject({ name: 'Star', photo: '/api/showcase/images/c1' });
  });
  it('imports every built-in video and photo as valid entries', () => {
    for (const item of [...builtInVideoEntries(), ...builtInGalleryEntries()])
      expect(() => showcaseEntrySchema.parse(item)).not.toThrow();
    expect(builtInVideoEntries()).toHaveLength(landingVideos.length);
  });
});
