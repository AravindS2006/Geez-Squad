import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  interleaveReels,
  landingVideos,
  posterSrc,
  previewSrc,
  previewsAllowed,
  stepIndex,
  totalMinutes,
  videoSrc,
  videosOf,
  type LandingVideo,
} from '@/lib/landing-videos';
import { privatePathReason } from '../scripts/public-file-policy.mjs';

const onDisk = (url: string) => join('public', url);

describe('landing videos', () => {
  it('lists every clip once, with its three files present and allowed in the repo', () => {
    const ids = landingVideos.map((video) => video.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const video of landingVideos) {
      // Built-in clips always have a silent loop (only admin-linked files have none).
      expect(previewSrc(video), video.id).not.toBeNull();
      for (const url of [videoSrc(video), previewSrc(video)!, posterSrc(video)]) {
        expect(existsSync(onDisk(url)), url).toBe(true);
        expect(privatePathReason(onDisk(url)), url).toBeNull();
      }
    }
  });
  it('keeps web-sized files: no raw uploads, light previews and posters', () => {
    for (const video of landingVideos) {
      expect(statSync(onDisk(videoSrc(video))).size, video.id).toBeLessThan(14 * 1024 * 1024);
      // A landscape clip's preview is the whole silent background loop of the celebrity band.
      expect(statSync(onDisk(previewSrc(video)!)).size, video.id).toBeLessThan(
        (video.landscape ? 800 : 400) * 1024,
      );
      expect(statSync(onDisk(posterSrc(video))).size, video.id).toBeLessThan(160 * 1024);
    }
  });
  it('has no stray files in public/videos', () => {
    const expected = new Set(
      landingVideos.flatMap((video) =>
        [videoSrc(video), previewSrc(video)!, posterSrc(video)].map((url) => url.split('/').pop()),
      ),
    );
    const stray = readdirSync(join('public', 'videos')).filter((file) => !expected.has(file));
    expect(stray).toEqual([]);
  });
  it('groups clips by kind for each section', () => {
    expect(videosOf('star')).toHaveLength(2);
    // The one landscape clip is a cinematic shot, not a celebrity session.
    expect(videosOf('star').filter((video) => video.landscape)).toHaveLength(0);
    expect(videosOf('story')).toHaveLength(10);
    expect(videosOf('squad', 'challenge', 'award')).toHaveLength(10);
    expect(landingVideos).toHaveLength(22);
  });
  it('formats running times', () => {
    expect(formatDuration(86)).toBe('1:26');
    expect(formatDuration(9.6)).toBe('0:10');
    expect(formatDuration(184)).toBe('3:04');
    expect(totalMinutes(videosOf('story'))).toBe(14);
    expect(totalMinutes([])).toBe(1);
  });
  it('steps through a playlist and stops at either end', () => {
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, 1, 3)).toBe(2);
    expect(stepIndex(0, -1, 3)).toBe(0);
    expect(stepIndex(1, -1, 3)).toBe(0);
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
  it('plays silent previews only without reduced motion or data saving', () => {
    expect(previewsAllowed({ reducedMotion: false, saveData: false })).toBe(true);
    expect(previewsAllowed({ reducedMotion: true, saveData: false })).toBe(false);
    expect(previewsAllowed({ reducedMotion: false, saveData: true })).toBe(false);
  });
});

describe('hero reel wall', () => {
  const clip = (id: string, extra: Partial<LandingVideo> = {}): LandingVideo => ({
    id,
    kind: 'story',
    title: id,
    caption: '',
    seconds: 10,
    ...extra,
  });

  it('mixes the playlists one clip at a time, skipping landscape and repeated clips', () => {
    const reels = interleaveReels(
      [
        [clip('s1'), clip('s2'), clip('s3')],
        [clip('q1'), clip('s1')],
        [clip('wide', { landscape: true }), clip('t2')],
      ],
      10,
    );
    expect(reels.map((video) => video.id)).toEqual(['s1', 'q1', 's2', 't2', 's3']);
  });

  it('stops at the limit and copes with empty playlists', () => {
    expect(interleaveReels([[clip('a'), clip('b'), clip('c')], []], 2).map((v) => v.id)).toEqual([
      'a',
      'b',
    ]);
    expect(interleaveReels([], 12)).toEqual([]);
  });

  it('keeps two admin entries of the same clip apart by their entry key', () => {
    const reels = interleaveReels([[clip('x', { key: 'e1' }), clip('x', { key: 'e2' })]], 5);
    expect(reels).toHaveLength(2);
  });
});
