# Geez Squad: project context for coding agents

Last reconciled with source: 1 December 2026 (fourth client feedback round, see
`CLIENT_FEEDBACK_2026-12-01-ROUND-4.md`, which wins over the third,
`CLIENT_FEEDBACK_2026-11-30-ROUND-3.md`, the second, `CLIENT_FEEDBACK_2026-11-30.md`, and the
first, `CLIENT_FEEDBACK_2026-11-29.md`). Running costs: `DEPLOYMENT_COSTS.md`. Start here and in the root
`AGENTS.md`; `CLAUDE.md` imports that entry point. Source and current test results
take precedence over claims in older phase reports. Read the current user request
and Git status before making changes, and preserve work belonging to the user.

## Product and supported scope

Geez Squad is a studio management and online fitness coaching application. Admins
manage a studio, members, team, memberships, payments, physical classes and bookings.
Coaches train assigned members and host authorized live sessions. Trainees join
classes, practice independently, review workout history and keep a nutrition journal.
Public signup does not grant admin/coach privileges. Staff directory titles and
authenticated application roles are separate concepts.

Live coaching is 1-on-1 first: a session has one trainee by default and never more
than five (`MAX_CLASS_CLIENTS` in `class-policy.ts`, enforced by the command route's zod
schemas). One person per camera. The older 36-tile gallery code remains for legacy
sessions but is not a product target. Camera counting is the **coach's assistant**: trainees
see a plain video call in the live room (`discreet` analyzer: no skeleton, count, countdown,
set controls, cue card, settings, tracking wording or rep sound; sets arm by themselves) while
counting feeds the coach, who fixes miscounts per set (`count-corrections.tsx`, append-only
corrections). Trainee practice is manual and timed only; coaches keep camera practice. Ordinary sessions are not recorded. Camera frames
are analyzed locally; saved metrics and optional local diagnostic traces have
different privacy rules.

Keep the existing providers and branding. Native apps, wearables, class recording,
payroll and new billing products are outside the current phase unless requested.

## Runtime and first local run

Use Node 22.22+ within the declared Node 22 major. Check `package.json` for exact
dependency versions and supported commands instead of assuming familiar Next.js APIs.
This project uses the App Router, React client components, plain CSS/CSS modules,
Prisma, Better Auth, LiveKit and a MediaPipe worker.

```sh
npm ci
npm run setup
node scripts/local-coaching-check.mjs build
node scripts/local-coaching-check.mjs dev
```

`setup` preserves an existing `.env`, or creates a random local auth secret and a
SQLite development configuration when absent. Inspect configuration by key/status,
never by dumping values. `local-coaching-check.mjs` overrides the database to the
ignored `test-results/coaching-phase.db`, disables external video/mail/billing,
and uses disposable test authentication. Its `build` initializes that database and
generates the SQLite client. `dev` serves source on localhost:3000; `serve` serves
the production build. Run one server at a time. On Windows stop it before production
builds or Prisma generation to avoid locking the query engine DLL.

In a second terminal use the same runner for `unit`, `api`, `roles`, `studio`,
`coaching`, `next`, `account`, `e2e`, and `a11y`. Using the runner for both server and tests
keeps their database and auth configuration aligned. Tests use `example.test`
accounts and synthetic media. Do not invoke fixture scripts against a hosted URL
or a production database just because credentials happen to be present.

`/demo` is an illustrative, in-memory workspace. `/demo?view=practice` performs
actual local camera analysis when enabled, with no saved customer history.
`/app` is authenticated. `/studio/[id]` checks class eligibility and permissions.

## Architecture map

| Area | Entry points and responsibilities |
| --- | --- |
| Routes and app shell | `src/app/`, `src/components/workspace.tsx`, `src/lib/workspace.ts`; server loads authorized workspace data, client renders selected views |
| Authentication | `src/lib/auth.ts`, `auth-client.ts`, `email-policy.mjs`, `login-destination.ts`, login/auth routes and `auth-form.tsx` |
| Authorization | `studio-access.ts`, `studio-team.ts`, `member-access.ts`, `exercise-access.ts`, `nutrition-access.ts`, `video-grants.ts`, `security.ts` |
| Mutations | `src/app/api/command/route.ts` is the central authenticated command dispatcher; feature routes implement their own guarded reads/writes |
| Physical studio operations | `studio-operations.tsx`, `studio-operations-server.ts`, `studio-bookings.ts`, team/classes/bookings/membership API routes |
| Live sessions | `studio.tsx` owns meeting state, room, tracks, controls, reconciliation, private cues and device preferences |
| Coach video UI | `coach-monitor.tsx` owns stable roster order, density, paging, search, attention and focused trainee details |
| Screen sharing/devices | `meeting-presentation.tsx`, `video-devices.tsx`, `join-devices.ts`, `meeting-policy.ts` |
| Solo practice | `camera-practice.tsx` owns movement/assigned-plan navigation and the optional guide; it renders `WorkoutPlayer` |
| Workout execution | `workout-player.tsx` chooses automatic/manual/timed execution, warm-up, set/rest progression and measurement source |
| Camera pipeline | `camera-analyzer.tsx`, `camera-access.ts`, `use-camera-layout.ts`, `public/pose-worker.js` |
| Counting and evidence | `pose-engine.ts`, `pose-geometry.ts`, `pose-joints.ts`, `pose-continuity.ts`, `exercise-profiles.ts`, `rep-events.ts` |
| Configuration and contracts | `exercise-library.ts`, `catalog.ts`, `workout-config.ts`, `workout-run.ts`, `measurement-contract.ts`, `validation.ts`, `types.ts` |
| History and corrections | `workout-save.ts`, history/totals/progress modules, workout-sets/history/corrections API routes and `training-progress.tsx` |
| Nutrition | `nutrition-manager.tsx`, `nutrition.ts`, `nutrition-access.ts`, `/api/nutrition` |
| Session and weekly reports | `session-report.ts` (pure builders, calorie estimate, weaknesses), `corrective-plan.ts`, `report-server.ts` (authorized loading), `report-email.ts`, `/api/session-reports`, `/api/weekly-report`, `/api/weekly-report/cron`, `session-reports.tsx`, `weekly-report.tsx`, `report-card.tsx`, `demo-reports.ts` (sample data for `/demo` only) |
| Community and chat | `community.ts` (schemas, leaderboard), `community-access.ts` (who may post, moderate and message whom), `/api/community`, `/api/messages`, `community.tsx`, `messages.tsx` |
| Public landing page | `src/app/page.tsx`, `src/components/landing/*` (five logo circles, movement explorer, programs, coach showcase, world clock, challenge join flow), `brand-moments.ts` (time of day and festival tint), `landing-content.ts` (built-in fallback content), `contact.ts` (the only contact phone/email) |
| Body scan (public, camera-only fitness check) | `/scan` (`src/app/scan/page.tsx`), `src/components/body-scan/*` (guided flow, `use-pose-camera.ts`, report), `src/lib/body-check.ts` (pure framing, metrics, scoring, report), landing teaser `scan-teaser.tsx`. On-device only, no API or schema; last result kept in `localStorage` (`geez-body-scan`). Tests: `tests/body-check.test.ts`, `tests/e2e/body-scan.spec.ts`. Pilot runbook: `docs/GYM_PILOT.md` |
| Showcase (admin-managed landing content) | `showcase.ts` (schemas, public selection, fallbacks), `showcase-server.ts`, `/api/showcase`, `/api/showcase/images`, `showcase-manager.tsx` (Administration → Showcase) |
| Assistant | `assistant/assistant.tsx` ("Ask Geez", `AssistantButton`), `assistant-flow.ts`, `challenge-pass.ts`, `studio-time.ts` |
| Coach logbook (online and in-studio) | `studio-floor.ts` (schemas, mobility screen, calendar), `coach-logbook.ts` (notebook shorthand parser, energy model, last-time memory and progression, report roll-up), `studio-floor-access.ts`, `studio-check-in.ts`, `/api/studio-floor` (sessions with `mode` and `bodyweightKg`, coach-logged `meal`/`removeMeal`), `/api/my-studio`, `studio-floor.tsx` (the "Coach logbook" view, id `floor`), `coach-logbook.tsx` (LogSession, MealLog), `trainee-profile.tsx`, `activity-calendar.tsx` |
| Food model and energy | `food-model.ts` (food table and plain-words parser), `food-writer.tsx` (journal and coach food box), `energy-server.ts` (training kcal per day for the journal), `calorie-math.ts` (`GROUP_MET`, targets) |
| Site visitors | `site-analytics.ts` (beacon schema, bot/opt-out filters, `visitorCounts`), `site-analytics-server.ts`, `site-tracker.tsx` (one beacon per page view), `/api/site-events`, `/api/site-analytics`, `site-traffic.tsx` |
| Live coach kit | `live-coaching.ts`, `live-coach-kit.tsx` (one-tap cues, interval timer) used by `studio.tsx` and `coach-monitor.tsx` |
| Account lifecycle | `/api/export`, `/api/account` (self-service deletion), `account-deletion.ts`, `account-deletion-policy.ts`, `account-deletion.tsx` |
| Persistence | `prisma/schema.prisma`, paired `prisma/migrations/` and `prisma/postgres/migrations/`, `src/lib/db.ts` |
| PWA | `src/app/manifest.ts`, `public/sw.js`, `public/offline.html`, `app-install.tsx` |
| Deployment | `vercel.json`, `scripts/production-check.mjs`, `production-config.mjs`, `postgres.mjs`, `.github/workflows/ci.yml` |

Names above without directories refer to `src/lib/` unless shown as components.
Trace the relevant flow from UI through API/auth to database and back; do not fix
an authorization problem only by hiding a button.

## Camera and counting contracts

The observation path is camera → captured bitmap → worker inference → continuity
and joint validation → exercise geometry → per-limb states → rep events → technique
feedback → workout/metric summaries. The worker imports local MediaPipe assets
prepared by `scripts/prepare-assets.mjs`. Model, WASM and vision bundles are
generated/ignored rather than committed. Check their HTTP status when startup fails.

Desktop worker tracking attempts Heavy first. iPhone/iPad starts Full through the
lazy HTML-canvas compatibility runtime in `pose-browser.ts`; worker graphics or
video-bitmap failures on other browsers can also select that path. GPU/CPU recovery
and sustained-latency fallback to Full/Lite remain bounded. A timer backs up stalled
video-frame callbacks. Only one inference is in flight. The analyzed image and landmarks
are presented together. Rendering smoothing, camera mirroring and UI resizing must
not invent counting evidence, swap anatomical left/right, or replace the active
camera stream. Stop owned tracks and workers on exit, but never stop a borrowed
LiveKit track when an analyzer changes layout or tracking mode. Late permission
grants after cancellation/timeout must be stopped; manual preview shares that rule.

Curl modes are explicit: left, right, both together, alternating. Bilateral reps
require paired overlapping arm cycles; alternating target progress is the lesser
arm total. One-arm movement does not advance bilateral targets. Freeze mode during
a set. Preserve separate arm events, ranges and tempo; do not assume the total
increments by exactly one. Since `profile-v12` a rep counts when it reaches
`PARTIAL_REP_REACH` (65%) of the coach-approved range. It is rejected as a different movement
only when more than 35% of its observed time was in an invalid position and it is still
invalid at the end, or when 60% or more (`WRONG_MOVEMENT_SHARE`) was invalid; shortfalls are counted as partial (`partialReps`) and
lower the rep quality instead of rejecting the rep. Mostly-invalid cycles (a different
movement) and reps faster than `FAST_REP_SHARE` of the minimum duration are still rejected.
Count observed movement independently of technique feedback. Voice (speech synthesis)
cues were removed at the studio's request; only an optional rep sound remains, off by default. Brief uncertainty preserves observed evidence without adding hidden time
or endpoints. Sustained loss or incompatible geometry requires fresh readiness.

The 53-exercise catalog (36 earlier plus 17 Geez Squad mobility and conditioning drills
such as duck walk, bear crawl and crab walk, all manual or timed) separates definitions
from measurement capabilities. The
12 original camera profiles plus 13 single-camera-trackable additions (hammer curl,
goblet/sumo squat, reverse lunge, incline/knee push-up, front raise, wall sit,
Romanian deadlift, overhead triceps extension, band row, high knees, step jack) are
automatic beta. High knees counts left+right pairs and requires depth (world)
landmarks. The other 11 exercises are manual or timed. No profile becomes
validated until `npm run pose:evaluate -- <manifest> --release-gates` passes for it.
Clients older than coaching client v2 can render only `LEGACY_AUTOMATIC_IDS`. Custom exercises are studio-scoped
and cannot acquire automatic support by copying thresholds. Never claim clinical
angle accuracy, safety, calories or physical pilot precision from unit tests.

Geometry source (rules `profile-v9` and later): side and front profiles, plus shoulder press, measure
with on-screen angles (`usesImageGeometry` in `exercise-profiles.ts`) because monocular
depth landmarks read full extension 15-30 degrees short on real footage. Depth stays for
movement toward the camera (curls, overhead triceps, high knees), the side plank and for a trainee's saved
3D calibration. `profile-v10` changed only two defaults: lateral raise start 20 to 28 degrees
and shoulder press top 155 to 140 degrees (press minimum range 39 degrees). Saved configs that
still hold the old values are moved to the new defaults silently (`SUPERSEDED_DEFAULTS` in
`workout-config.ts`, stamped by `DEFAULTS_GENERATION`). `profile-v11` narrows the untouched
default curl and hammer curl range from 145/85 to 135/91 on the Full and Lite models, which
read a narrower elbow range than Heavy (`modelEndpoints` in `exercise-profiles.ts`; `analyzePose`
takes the loaded model). Calibrated or hand-tuned ranges and Heavy are unchanged.
`tests/pose-regression.test.ts` replays synthetic per-model angle traces through `replayPoseReport`
to pin the v10/v11 counts; it is synthetic, not accuracy or release evidence.

Use `pose-diagnostics.ts` and `pose-replay.ts` for opt-in local evidence. No camera
frames, landmark traces or research recordings are automatically uploaded.
`npm run pose:clips -- <manifest.json>` (`scripts/pose-clip-check.mjs`) decodes local video
clips in Edge, runs the real model on every frame and replays the landmarks through the
engine; `--no-depth` recounts with image-plane geometry only. It is a smoke check of the
model-to-count path. Internet clips are not consented, annotated or physical-device
evidence and never feed the release gates.

## Plans, records and privacy

- A workout has stable run and block identities. The same exercise may appear more
  than once; never identify a block only by its exercise ID.
- A class uses a frozen workout snapshot and revision/sequence reconciliation.
  Changes finalize observed partial work rather than silently dropping it.
- Confirmed progress/checkpoints and pending saves are scoped to the authenticated
  account. Saves are idempotent and retries must not create duplicate sets.
- Corrections retain original automatic/manual measurements, author and reason.
  Effective totals are derived; live automatic counters never decrease.
- Per-hand versus total external load is explicit. Do not invent semantics for
  legacy records or fabricate historical left/right counts.
- History uses cursors and server-filtered aggregates, not totals of the first
  500 loaded rows.
- Nutrition sharing is off by default. Recheck the current coach assignment and
  studio scope on reads and writes; staff status alone is insufficient. By studio decision
  (round 4) the assigned coach or an admin may always *log* meals for a member through the
  logbook (`loggedById`); reading the member's own entries still needs sharing.
- Session reports: the trainee, the class's host coach or an admin. The same class managers
  list and correct a class's counted sets (`managesClassSets` in `class-set-access.ts`). Check-in data and
  the trainee's phone only for the trainee, an admin or the current primary coach.
  Weekly reports: the trainee, their primary coach (from the assignment date) or an
  admin; anyone else gets 404. Calories are a labeled MET estimate, never a measurement.
- Community posts and challenges are studio-scoped. Private text and voice messages
  require a current primary coach assignment in either direction. Check access for
  every read, send and audio playback request. Reassignment ends the old coach's
  access without deleting the conversation.
- Reception requires a verified account linked to an active staff record with
  matching email. Check the separate booking grant for class changes. Only the
  studio owner can read or change payroll. See `docs/GEEZ_CLIENT_PLAN.md`.
- Membership expiry, role changes, coach reassignment and session revocation affect
  active room access. Keep HTTP authorization even when LiveKit notifies clients.

## Live coaching and UI ownership

Authenticated HTTP snapshots are the reconciliation fallback. Persist coach
commands/private cues before server-originated notifications. Sequence/revision
checks ignore stale notifications. Private cues target only the trainee; metrics
are restricted to authorized coaching views. Keep adaptive streaming, simulcast
and selective subscriptions: subscribe to the visible page plus the focused user,
and request higher quality only for focus. Keep stable alphabetical tile positions.

The new room geometry lives in `meeting-workspace.module.css` and practice geometry
in `camera-practice.module.css`. Shared appearance/legacy fallback lives in
`src/app/meeting.css` and older `globals.css` selectors. `next-phase.css` contains
nutrition/PWA/operations styles. Edit the owning module instead of adding another
global size override. Meetings/practice intentionally hide the regular workspace
chrome; they provide their own back navigation and persistent controls.

The coach's normal gallery has 12 trainees per desktop page and four per phone page;
the explicit overview supports 36. Workout queue/search tools are collapsible so
they do not consume the camera area. Metrics and the control dock float without
cropping full-body video. Focused trainee details enlarge the selected feed.
Trainee layout defaults to Balanced on larger screens and to Picture in picture on phones
(`max-width: 760px` or `max-height: 550px`) so the trainee's own camera is the main view;
the coach cue is a dismissible banner over the phone header that hides after 20 s (chat keeps
it). On phones (`max-width: 760px`) the floating coach tile is video and name only: its
Enlarge/Minimize controls cover the tile after a tap or on focus and hide after 4 s; the
mode links and capability badge share the camera's top bar instead of a row above it.
`trainee-mobile-layout.spec.ts` pins the phone camera share (75% at 390x844). Picture in picture and Coach focus
options. Saved user preferences remain respected.

Secondary room tools (Chat, Coach tools, Workout, Classmates, Options) live in one side
panel (`room-panel.tsx`, state in `use-room-panel.ts`, geometry math in `src/lib/room-layout.ts`):
docked beside the stage and resizable (300–560px, at most 45% of the room) on screens at
least 1024px wide and taller than 550px, floating (movable, resizable, kept inside the room)
on request, a side sheet on tablets and short landscape, and a bottom sheet on phones. Only
Join consent and End session stay modal. The dock is one full-width bar with three zones
(devices · class actions · room tools and Leave/End). Notices stay in flow above the stage.
The trainee's floating coach tile and the coach's My preview drag to the nearest corner.
See the `live-room-ui` skill; `live-room-panel.spec.ts` pins it.
Layout changes must preserve the analyzer DOM node, tracks, playback and counters.
Use `contain` for full-body camera/presentation media, keep video/canvas bounds
aligned, avoid covering important overlays, honor safe areas, provide 44px primary
controls and visible keyboard focus, and test short landscape screens.

## UI system

The workspace uses a light theme. The public landing page defaults to light and preserves a visitor-selected dark theme. See the [revamp plan](REVAMP.md) for the proposed direction and current evidence.
The chosen direction is "Performance studio": white surfaces, ink-black primary, volt
lime (`--accent` #bef264) used sparingly, and a dark graphite live room.
`src/app/theme.css` loads last and owns the shared component look (shell, buttons,
fields, cards, tables, badges, metrics); its generic rules skip `.meeting-practice` and
`.live-studio`, whose appearance lives in `meeting-workspace.module.css` (graphite
section at the end) without changing measured geometry. Keep tertiary text at or
darker than `--text-3` for AA contrast. Upcoming sessions use `isUpcomingSession` in
`coaching-insights.ts` everywhere (live, or scheduled and not yet over).
`src/app/tokens.css` (imported first) defines the type scale (`--fs-2xs` 11px to
`--fs-lg`), surfaces, text, brand, radius, shadow and motion tokens, plus legacy aliases
(`--bg`, `--ink`, `--muted`, `--line`, ...). Inter and Instrument Serif load through
`next/font` in the root layout. Workspace text uses the token scale; camera and meeting
rules intentionally keep their original pixel sizes because browser tests pin video
geometry. New UI should use tokens and `src/components/primitives/` (`toast` with
`useToast`, `bar-chart`); older shared pieces (`Avatar`, `EmptyState`, `Modal`,
`SectionTitle`) live in `src/components/ui.tsx`. The "Layout polish" block at the end
of `globals.css` unifies `.page-heading` with `.ops-heading`, inline checkbox labels,
the sidebar account row and phone session cards. Do not add a route `loading.tsx` above
pages that redirect: streaming turns the signed-out 307 into a 200.

## Verification matrix

| Change | Minimum relevant evidence |
| --- | --- |
| Any source change | `npm run typecheck`, `npm run format:check`, relevant unit tests, `npm run security:scan` before publication |
| Camera startup/lifecycle | `tests/camera-access.test.ts`, `tests/e2e/video-workspace.spec.ts`, `model.spec.ts`, `capture-resize.spec.ts` |
| Meeting/practice UI | Desktop + phone + landscape screenshots, `coach-layout.spec.ts`, `meeting-gallery.spec.ts`, practice/next-phase cases, axe scans and no page errors |
| Pose/counting | Engine/geometry/continuity/replay/calibration/measurement tests, guided/curl browser tests; use participant-disjoint consented physical trials for accuracy claims |
| Access/API | API, roles, studio, coaching, next-phase and `reports` (community, chat, reports) scripts against the isolated server; cross-studio and reassignment cases |
| Schema/records | Additive SQLite rehearsal plus independent PostgreSQL CI job, legacy/queue compatibility and correction/history tests |
| Release | Supported runtime production build, required CI gates, deployment health/auth barriers, correct production alias and documented recovery |

The browser configuration uses installed Edge and synthetic media. `model.spec.ts`
also executes the real WASM model. Synthetic landmark correctness and complete
video-to-count accuracy are separate validation layers. No browser test proves
physical device accuracy or a 60-minute distributed LiveKit class.

Run `npx playwright install webkit`, then the isolated runner's
`e2e --config playwright.webkit.config.ts` for WebKit mobile coverage. Its Windows
engine lacks WebRTC camera devices; source pixels are substituted while WebGL,
WASM, MediaPipe and rendering remain real. See `archive/IPHONE_COMPATIBILITY_2026-10-24.md`
for reproduction details and the physical-device checks still required.

Playwright may clean `test-results/browser-runs`. Keep database/runtime helpers
outside that subdirectory. Screenshots and traces stay local/ignored. CI does not
publish them, because traces can contain cookies and request bodies.

## Deployment and security boundaries

GitHub: `AravindS2006/Geez-Squad`; default branch `master`. Production:
`https://geez-squad.vercel.app`. Vercel's build command is `npm run build:vercel`.
Production uses PostgreSQL; local verification uses SQLite. Migrations use a direct
connection; runtime uses the provider's runtime connection. Generated PostgreSQL
schema/client files are not the source of truth.

Use additive migrations for both providers and verify PostgreSQL independently.
The CI PostgreSQL container is loopback-only and receives a fresh random credential;
the rehearsal rejects remote database hosts. A successful SQLite check alone is
insufficient. Do not create temporary schemas in production for rehearsals.

Use hosting metadata/authenticated access to verify deployment configuration. Never
export all production secrets, copy them into previews, weaken deployment protection,
or create public share links just to run a health check. Preview builds without
provider configuration may intentionally fail their prerequisites. Apply the user's
current release authorization and verify the actual alias after a promotion.

Read `SECURITY.md` before publishing. GitHub secret scanning/push protection and a
local pre-push guard reduce exposure risk. Install checksum-verified Gitleaks and
run `npm run security:install-hooks` in a new checkout. Never commit `.env`, keys,
cookies, databases, `.vercel/`, local reports or camera recordings. Environment
templates contain only blanks/placeholders. The historical GitGuardian alert in
PR #1 was a disposable test credential, not a production password; see
`archive/SECURITY_AUDIT_2026-10-24.md`. Do not rotate production credentials based only on
that old alert or suppress an unfamiliar new finding without investigation.

## Deeper references and known open gates

- `COACHING_PHASE_2026-10-24.md`: measurement/data contracts, curated library,
  rollout switches, pilot targets and the initial phase's architecture acceptance map.
- `DEPLOYMENT.md`, `OPERATIONS.md`, `SECURITY.md`: environment/recovery and secrets.
- `archive/BUG_AUDIT_2026-10-23.md`: account roles, assignments and feedback boundaries.
- `pose-engine-v3.md`, `archive/POSE_RELIABILITY_2026-10-13.md`: historical algorithm context;
  inspect current implementation/rule versions before reusing old assumptions.

Physical exercise validation, the device matrix (including iPhone Safari), and a
distributed 36-trainee soak test still require consent, people and devices. Keep
automatic capabilities beta and manual fallback available until their gates pass.
When delivering a change, record the exact checks run and anything awaiting real
device validation. Update this map when ownership, commands or contracts change.
