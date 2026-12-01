/**
 * Prepares one landing-page video from a source clip (needs ffmpeg and ffprobe on PATH):
 *
 *   node scripts/encode-landing-video.mjs <source.mp4> <slug> [posterSeconds]
 *
 * Writes three files next to each other in public/videos/:
 *   <slug>.mp4          the full clip, at most 540 px wide (1280 for landscape), H.264 + AAC,
 *                       with the index at the start so playback begins before it downloads
 *   <slug>-preview.mp4  a silent loop: for a portrait reel, 5 seconds from the poster time,
 *                       270 px wide, for tiles; for a landscape clip, the whole clip (up to
 *                       12 s) at 960 px, used as the background of the celebrity band
 *   <slug>.webp         the poster frame at the poster time
 *
 * The slug must be lowercase words joined by hyphens: the public-file policy only allows
 * landing videos named that way, directly in public/videos/ (see scripts/public-file-policy.mjs).
 * Then add the clip to src/lib/landing-videos.ts.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const [source, slug, posterArg] = process.argv.slice(2);
if (!source || !slug) {
  console.error('Usage: node scripts/encode-landing-video.mjs <source.mp4> <slug> [posterSeconds]');
  process.exit(1);
}
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
  console.error('The slug must be lowercase words joined by hyphens, for example story-asha.');
  process.exit(1);
}

function run(command, args) {
  const result = spawnSync(command, args, { encoding: 'utf8', windowsHide: true });
  if (result.status !== 0) {
    console.error(result.stderr || `${command} failed`);
    process.exit(result.status ?? 1);
  }
  return result.stdout;
}

const probe = JSON.parse(
  run('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height:format=duration',
    '-of',
    'json',
    source,
  ]),
);
const { width, height } = probe.streams[0];
const duration = Number(probe.format.duration);
const landscape = width > height;
const poster = Math.min(Math.max(Number(posterArg ?? duration * 0.1) || 0, 0), duration - 0.5);
const previewStart = landscape ? 0 : Math.max(0, Math.min(poster, duration - 5));
const previewLength = landscape ? Math.min(duration, 12) : 5;
const out = resolve('public/videos');
mkdirSync(out, { recursive: true });

// Full clip: talking heads and phone reels look clean at 540 px wide on any phone screen.
run('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-i',
  source,
  '-vf',
  `scale='min(${landscape ? 1280 : 540},iw)':-2:flags=lanczos,fps=30`,
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-crf',
  '27',
  '-maxrate',
  landscape ? '2400k' : '1300k',
  '-bufsize',
  landscape ? '4800k' : '2600k',
  '-profile:v',
  'high',
  '-pix_fmt',
  'yuv420p',
  '-c:a',
  'aac',
  '-b:a',
  '96k',
  '-ac',
  '2',
  '-movflags',
  '+faststart',
  `${out}/${slug}.mp4`,
]);
// Preview loop: silent, small and short, so a row of tiles can play without hurting data use.
// A landscape background loop is larger but still light to decode: no sound, 960 px, and a
// key frame every second so it loops without a stall.
run('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-ss',
  String(previewStart),
  '-t',
  String(previewLength),
  '-i',
  source,
  '-vf',
  `scale=${landscape ? 960 : 270}:-2:flags=lanczos,fps=${landscape ? 30 : 24}`,
  '-an',
  '-c:v',
  'libx264',
  '-preset',
  'slow',
  '-g',
  landscape ? '30' : '48',
  '-crf',
  landscape ? '28' : '30',
  '-profile:v',
  'main',
  '-pix_fmt',
  'yuv420p',
  '-movflags',
  '+faststart',
  `${out}/${slug}-preview.mp4`,
]);
run('ffmpeg', [
  '-v',
  'error',
  '-y',
  '-ss',
  String(poster),
  '-i',
  source,
  '-frames:v',
  '1',
  '-vf',
  `scale=${landscape ? 960 : 540}:-2:flags=lanczos`,
  '-c:v',
  'libwebp',
  '-quality',
  '78',
  `${out}/${slug}.webp`,
]);

const kb = (file) => Math.round(statSync(`${out}/${file}`).size / 1024);
console.log(
  `${slug}: ${Math.round(duration)}s ${landscape ? 'landscape' : 'portrait'} · full ${kb(`${slug}.mp4`)} KB · preview ${kb(`${slug}-preview.mp4`)} KB · poster ${kb(`${slug}.webp`)} KB`,
);
