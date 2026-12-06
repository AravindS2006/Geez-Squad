/**
 * The studio's own videos on the landing page: celebrity sessions, member stories, challenges,
 * coach awards and squad life. Shown with the studio's permission.
 *
 * Each clip is three files in public/videos/, made by scripts/encode-landing-video.mjs:
 * `<id>.mp4` (the full clip, with sound), `<id>-preview.mp4` (a silent five-second loop for
 * tiles) and `<id>.webp` (the poster). Captions only state what the clip itself shows or says.
 * Pure, so the list and the player's navigation can be unit tested.
 */

export type VideoKind = 'star' | 'story' | 'challenge' | 'award' | 'squad';

export type LandingVideo = {
  /** Lowercase words joined by hyphens; also the file name in public/videos/. */
  id: string;
  kind: VideoKind;
  title: string;
  caption: string;
  /** Length of the full clip, in whole seconds. */
  seconds: number;
  /** Landscape clips (16:9); everything else is a 9:16 phone reel. */
  landscape?: boolean;
  /** React key when the same clip can appear twice (admin entries use their entry id). */
  key?: string;
  /** Full clip URL when it is not public/videos/<id>.mp4 (an admin-linked file). */
  src?: string;
  /** Poster URL when it is not public/videos/<id>.webp (an admin-uploaded cover). */
  poster?: string;
  /** Silent loop URL; null when the clip has none (tiles then stay still). */
  preview?: string | null;
};

export const KIND_LABEL: Record<VideoKind, string> = {
  star: 'Celebrity session',
  story: 'Member story',
  challenge: 'Challenge',
  award: 'Award',
  squad: 'Squad life',
};

export const landingVideos: LandingVideo[] = [
  // Celebrity sessions.
  {
    id: 'star-deepa-balu',
    kind: 'star',
    title: 'Deepa Balu',
    caption: 'Official workout',
    seconds: 36,
  },
  {
    id: 'star-divya-ganesan',
    kind: 'star',
    title: 'Divya Ganesan',
    caption: 'Official workout',
    seconds: 34,
  },
  // Member stories, in their own words.
  {
    id: 'story-akshaya',
    kind: 'story',
    title: 'Akshaya',
    caption: 'Her transformation story',
    seconds: 86,
  },
  {
    id: 'story-five-years',
    kind: 'story',
    title: 'Online member',
    caption: 'Five years and two pregnancies with the squad',
    seconds: 87,
  },
  {
    id: 'story-srividya',
    kind: 'story',
    title: 'Srividya',
    caption: 'Training online from Auckland',
    seconds: 76,
  },
  {
    id: 'story-muralidas',
    kind: 'story',
    title: 'Muralidas',
    caption: 'His back-pain story',
    seconds: 49,
  },
  {
    id: 'story-nivetha',
    kind: 'story',
    title: 'Nivetha',
    caption: 'In conversation with her coach',
    seconds: 77,
  },
  {
    id: 'story-uk-client',
    kind: 'story',
    title: 'UK client',
    caption: 'Training online from the UK',
    seconds: 155,
  },
  {
    id: 'story-vishnupriya',
    kind: 'story',
    title: 'Vishnupriya',
    caption: 'With her coach',
    seconds: 184,
  },
  { id: 'story-sahana', kind: 'story', title: 'Sahana', caption: 'Member story', seconds: 48 },
  { id: 'story-shyam', kind: 'story', title: 'Shyam', caption: 'Member story', seconds: 50 },
  { id: 'story-arun', kind: 'story', title: 'Arun', caption: 'Member story', seconds: 49 },
  // Squad life: challenges, awards and the studio floor.
  // A cinematic shot with a fitness professional; not a celebrity session. The id keeps the
  // original file names in public/videos/ (and any Showcase entry that imported it).
  {
    id: 'star-slay-with-sri',
    kind: 'squad',
    title: 'Slay with Sri',
    caption: 'A cinematic shoot with a fitness professional at the studio',
    seconds: 10,
    landscape: true,
  },
  {
    id: 'squad-montage',
    kind: 'squad',
    title: 'The squad',
    caption: 'Group training on the studio floor',
    seconds: 41,
  },
  {
    id: 'challenge-360-announcement',
    kind: 'challenge',
    title: '360 Challenge',
    caption: 'The announcement',
    seconds: 37,
  },
  {
    id: 'challenge-360',
    kind: 'challenge',
    title: '360 Challenge',
    caption: 'The squad takes it on',
    seconds: 23,
  },
  {
    id: 'challenge-hit-or-sip',
    kind: 'challenge',
    title: 'Hit or Sip',
    caption: 'Hit the target or sip pavakkai juice',
    seconds: 55,
  },
  {
    id: 'challenge-dizzy-izzy',
    kind: 'challenge',
    title: 'Dizzy Izzy',
    caption: 'Spin round the bat, then run',
    seconds: 96,
  },
  {
    id: 'challenge-dare',
    kind: 'challenge',
    title: 'Dare Challenge',
    caption: 'Squad challenge',
    seconds: 80,
  },
  {
    id: 'challenge-one-arm-press',
    kind: 'challenge',
    title: 'One-Arm Press-Up',
    caption: 'Squad challenge',
    seconds: 51,
  },
  {
    id: 'award-peter',
    kind: 'award',
    title: 'Coach Excellence Award',
    caption: 'Peter',
    seconds: 48,
  },
  {
    id: 'award-vignesh',
    kind: 'award',
    title: 'Coach Excellence Award',
    caption: 'Vignesh',
    seconds: 78,
  },
];

export const videoSrc = (video: LandingVideo) => video.src ?? `/videos/${video.id}.mp4`;
export const previewSrc = (video: LandingVideo) =>
  video.preview === undefined ? `/videos/${video.id}-preview.mp4` : video.preview;
export const posterSrc = (video: LandingVideo) => video.poster ?? `/videos/${video.id}.webp`;

export function videosOf(...kinds: VideoKind[]) {
  return landingVideos.filter((video) => kinds.includes(video.kind));
}

/** "1:26" for 86 seconds. */
export function formatDuration(seconds: number) {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}

/** Total running time in whole minutes (at least 1). */
export function totalMinutes(videos: LandingVideo[]) {
  return Math.max(1, Math.round(videos.reduce((sum, video) => sum + video.seconds, 0) / 60));
}

/** The player's next index: steps within the playlist and stops at either end. */
export function stepIndex(current: number, delta: number, length: number) {
  if (length <= 0) return 0;
  return Math.min(length - 1, Math.max(0, current + delta));
}

/**
 * Silent preview loops play only when the visitor has not asked for reduced motion or for
 * data saving; otherwise tiles show their poster and play only when tapped.
 */
export function previewsAllowed(options: { reducedMotion: boolean; saveData: boolean }) {
  return !options.reducedMotion && !options.saveData;
}

/**
 * Mixes several playlists one clip at a time (first of each, then second of each, …), so a
 * wall of reels shows members, the squad and stars side by side. Landscape clips are left out
 * because the wall's tiles are 9:16, and a clip that appears in two lists is kept once.
 */
export function interleaveReels(lists: LandingVideo[][], limit: number) {
  const out: LandingVideo[] = [];
  const seen = new Set<string>();
  const longest = Math.max(0, ...lists.map((list) => list.length));
  for (let round = 0; round < longest && out.length < limit; round++) {
    for (const list of lists) {
      const video = list[round];
      if (!video || video.landscape) continue;
      const key = video.key ?? video.id;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(video);
      if (out.length >= limit) break;
    }
  }
  return out;
}
