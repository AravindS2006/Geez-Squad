import { existsSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  formatDuration,
  landingVideos,
  posterSrc,
  previewSrc,
  previewsAllowed,
  stepIndex,
  totalMinutes,
  videoSrc,
  videosOf,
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
    expect(videosOf('star')).toHaveLength(3);
    expect(videosOf('star').filter((video) => video.landscape)).toHaveLength(1);
    expect(videosOf('story')).toHaveLength(10);
    expect(videosOf('squad', 'challenge', 'award')).toHaveLength(9);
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
