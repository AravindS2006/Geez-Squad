/**
 * Lists every line the fitness check's voice coach can say (src/lib/scan-coach.ts) with the clip
 * file name each one is played from, as JSON on stdout. scripts/coach-voice.py records them:
 *
 *   node scripts/coach-voice.mjs | python3 scripts/coach-voice.py <kokoro-model-dir>
 *
 * Run it again whenever a coach line changes; tests/scan-coach.test.ts fails while any line has
 * no clip in public/coach-voice/ or a clip is left over.
 */
import { allCoachLines, coachClipName } from '../src/lib/scan-coach.ts';

process.stdout.write(
  JSON.stringify(
    allCoachLines().map((text) => ({ text, file: coachClipName(text) })),
    null,
    2,
  ),
);
