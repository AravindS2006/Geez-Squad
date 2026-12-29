# Dependency and model provenance

Framework: Next.js 16.3.8 and React 19.3.0. Authentication: Better Auth 1.7.7. ORM: Prisma 6.19.3. Video: LiveKit browser/server SDKs. Icons: Lucide. Billing: Stripe SDK. Full resolved dependency versions are in package-lock.json.

MediaPipe Tasks Vision is pinned to 0.10.35 (Apache-2.0 package). The app uses Google's Pose Landmarker float16 model bundles, version 1. Full is the default, Heavy is selectable for faster devices, and Lite is selectable for performance. Official model details and license are documented in Google's [BlazePose GHUM model card](https://storage.googleapis.com/mediapipe-assets/Model%20Card%20BlazePose%20GHUM%203D.pdf).

| Variant | Versioned source | SHA-256 |
| --- | --- | --- |
| Lite | [pose_landmarker_lite.task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) | `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a` |
| Full | [pose_landmarker_full.task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task) | `5134a3aad27a58b93da0088d431f366da362b44e3ccfbe3462b3827a839011b1` |
| Heavy | [pose_landmarker_heavy.task](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task) | `64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b` |

The setup/build script copies the installed pinned CJS vision bundle as a classic worker script and copies both SIMD/non-SIMD WASM assets. Classic workers are required by this version's WASM script-loading path; no main-thread inference fallback is used. GPU inference uses an OffscreenCanvas when available and falls back to CPU initialization. Assets are generated locally and ignored in source control. Production builds reproduce them and verify all three model checksums, including existing cached files. The app does not download arbitrary `latest` models at runtime.

The adaptive filter implementation follows the speed-dependent cutoff described by Casiez, Roussel, and Vogel in [1€ Filter: A Simple Speed-based Low-pass Filter for Noisy Input in Interactive Systems](https://gery.casiez.net/1euro/), CHI 2012. The app's filter, exercise profiles, geometric checks, and state machine are application source code rather than a trained exercise-classification model. See [research notes](pose-research-notes.md) for the model comparison and selection rationale.

The npm audit initially identified a deepmerge-ts build-tool advisory inherited through Prisma config. An explicit deepmerge-ts 8 override resolves it; database generation and production builds were checked with that override. Re-evaluate/remove the override when a supported Prisma release incorporates the fix. `.npmrc` records legacy peer resolution because the workstation's npm 10.9.2 resolver crashed while exploring optional Vitest peers; the committed lockfile fixes the resolved graph. Avoid blind force-upgrades.

## Body scan voice clips

`public/coach-voice/*.mp3` are the body scan coach's lines, pre-recorded so the scan does not depend on a phone's own text-to-speech. They were synthesised offline with the [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) model (Apache-2.0, voice `af_heart` at 0.95 speed) through [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) 2.0.3 (Apache-2.0, `kokoro-multi-lang-v1_0` export) and encoded with ffmpeg. No model or runtime ships with the app; only the MP3s do. To change a line, edit `src/lib/scan-coach.ts`, then run `node scripts/coach-voice.mjs | python scripts/coach-voice.py <kokoro model dir>`: it writes the missing clips and removes stale ones. `tests/scan-coach.test.ts` fails if any line lacks a clip.

## Trainer libraries

The files `public/library/1F3CB.svg` and `public/library/1F957.svg` are unchanged [OpenMoji](https://openmoji.org/) weightlifting and salad illustrations from the [color SVG collection](https://github.com/hfg-gmuend/openmoji/tree/master/color/svg). Graphics by OpenMoji are licensed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The decorative images have fixed dimensions and empty alt text beside equivalent headings.

The local exercise reference file contains difficulty, category and muscle metadata for 12 matched movements extracted from [Free Exercise DB](https://github.com/yuhonas/free-exercise-db/blob/main/dist/exercises.json), released under [The Unlicense](https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE). The upstream photographs have unclear rights and are excluded. Native exercise guidance and measurement capabilities remain authoritative for the app.

The food library scales existing approximate portions. Its estimates do not claim USDA or ICMR-NIN verification. Wger, USDA, ICMR-NIN and Wikimedia were unavailable through the Cloud network. No external key or remote image fetch is required at runtime.
