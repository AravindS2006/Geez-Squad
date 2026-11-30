# Client feedback release: 30 November 2026

Second round of studio feedback after the 29 November release (`CLIENT_FEEDBACK_2026-11-29.md`).
Geez Squad is a celebrity fitness studio first (offline, Saligramam, Chennai) with online
clients in India, the US, the UK, Dubai and Australia. This release is the source of truth for
the contracts below; `AI_HANDOFF.md` links here.

## What the studio asked for, and what "done" means

| Request | Done means | Where |
| --- | --- | --- |
| Five logo circles with animated diet/emoji art; Fuel primary; switch Fuel ⇄ Mood continuously | Hero shows the five glossy logo circles; Fuel is the default; the circles switch between Fuel and Mood every 5.5 s (hover/focus holds, Pause button stops, reduced motion stays on Fuel); the Gear set is gone (superseded: round 3 brings Gear back, see `CLIENT_FEEDBACK_2026-11-30-ROUND-3.md`) | `landing/hero-orbits.tsx`, `landing/orbit-icons.tsx` |
| Geez method: mobility training and workouts, not duck walk | Method is Mobilise → Strengthen → Recover; the explorer shows four mobility drills and five workouts; no duck walk on the public page, demo copy, starter plan or corrective plans | `landing-content.ts`, `landing/figures.ts`, `catalog.ts`, `corrective-plan.ts` |
| Coach showcase like the old site, 20+ coaches, phone fix | Founder spotlight, photo cards (name in condensed caps, bio on hover/focus), specialty filters from 8 coaches, snap carousel on phones, "show all", a face wall from 6 coaches, profile dialog with "Train with …" | `landing/coach-showcase.tsx`, `public/coaches/*.webp` |
| Monthly achievers, challenges (and coaches) configurable by the admin, with images | Administration → Showcase: add, edit, publish/unpublish, reorder and remove coaches, monthly achievers and monthly challenges, each with a browser-resized photo; sections with no entries fall back to the built-in content | `showcase-manager.tsx`, `/api/showcase`, `/api/showcase/images`, `showcase.ts`, `showcase-server.ts` |
| Assistant in the app guiding to WhatsApp | "Ask Geez": 4–5 taps (free trial, workout/diet question, pricing, challenge, office) → WhatsApp message to +91 96000 64354, or call/email; times shown in the visitor's zone | `assistant/assistant.tsx`, `assistant-flow.ts`, `contact.ts` |
| Contact details | Only `+91 96000 64354` and `info@geezsquad.com` are shown for contact | `contact.ts` |
| Joining a challenge without an account, guided to the studio | Join flow: level → way in (studio kickoff recommended) → kickoff day and slot → challenge pass with WhatsApp confirmation, a calendar file and optional signup | `landing/challenge-board.tsx`, `challenge-pass.ts` |
| No login walls for new visitors | Every landing CTA opens the assistant, WhatsApp, the join flow or the sample app; programs and plans are public; `/login` offers "Book a free trial" | `src/app/page.tsx`, `auth-form.tsx` |
| Login redesign without the image, portal refresh | New sign-in page (brand panel, no photo); five-circle brand mark and condensed page headings across the app | `auth-form.tsx`, `auth.css`, `ui.tsx` (`Brand`), `theme.css`, `geez-logo.tsx` |
| Trainee profile | My profile: hero with streak, front-desk check-in, stats, calendar, mobility radar, coach-logged sessions | `trainee-profile.tsx`, `/api/my-studio` |
| Calendar for attendance and check-in | Month calendar of studio visits, floor sessions, daily check-ins, app workouts and mobility screens; on the profile and in a member's studio history | `activity-calendar.tsx`, `studio-floor.ts` (`calendarDays`, `activeStreak`) |
| Offline studio coaching | Studio floor (coach/admin): daily front-desk check-in code with a full-screen reception view, who is in today, a big-button floor session logger (sets, reps, load, rest timer, energy, note) that also marks attendance, a six-test Geez mobility screen (0–3 each → 0–100), member history | `studio-floor.tsx`, `/api/studio-floor`, `/api/my-studio`, `studio-floor-access.ts`, `studio-check-in.ts` |
| Live coaching improvements | One-tap cues (praise, form, pace) in Coach tools and the focused-trainee panel; an interval timer (Tabata, 40/20, 45/15, EMOM) that can announce Work/Rest to the class | `live-coach-kit.tsx`, `live-coaching.ts`, `studio.tsx`, `coach-monitor.tsx` |
| Nutrition journal | Seven-day strip, rings against targets, macro split, one-tap water, quick-add South Indian foods (approximate, editable), meal icons, logging streak | `nutrition-manager.tsx`, `nutrition-foods.ts`, `next-phase.css` |
| Progress report email by admin or coach only | The trainee's "Email me" is gone and `POST /api/weekly-report` refuses a trainee emailing their own report (403); session reports were already manager-only | `weekly-report.tsx`, `/api/weekly-report` |
| Workout plans and camera practice | Plan cards with a moving figure, sets, minutes and exercises; library tiles with per-exercise figures and how each is measured; practice guide shows the moving figure | `plan-library.tsx`, `exercise-figure.tsx`, `camera-practice.tsx` |
| Clients abroad | Session rows and the next-session card show the viewer's time plus studio time (IST) outside India; the landing page shows coaching hours in Dubai, London, New York, San Francisco and Sydney | `time-provider.tsx`, `studio-time.ts`, `landing/world-clock.tsx` |
| Merge conflict | PR #57's last commit (WRONG_MOVEMENT_SHARE rule, e2e alignment) is on this branch with the owner's real coach data kept | `pose-engine.ts` |

## Contracts

- **Showcase**: writes need an active studio admin (`requireStudio(..., 'admin')`) inside the
  transaction; entries are studio-scoped and another studio's ids read as 404. Photos are
  JPEG/PNG/WebP up to 450 KB, checked by magic bytes, stored as bytes. A photo is public only
  while a published entry uses it; otherwise only its studio's admins can load it. Orphan
  photos are removed after a day; a photo goes with its last entry. The landing page shows the
  studio in `LANDING_STUDIO_ID`, or the oldest active studio.
- **Studio floor**: a coach reaches only members whose current primary coach they are (admins:
  every active member), with or without an app account; a revoked trainee grant ends access;
  others get 404. Floor sessions use a client id, so a retried save updates the same row, and
  each save marks attendance for that day. Dates are limited to the last 30 days.
- **Front-desk check-in**: the code is four digits derived from the auth secret, the studio and
  the IST day (no storage). Only a linked, active member of the studio can check in; a second
  check-in the same day is a no-op.
- **Weekly report email**: staff only. The order of checks in `POST /api/weekly-report` is self
  (403) → rate limit → delivery configured (503) → authorization in the transaction (404).
- **Live cues**: quick cues and timer announcements go through the existing cue path (persisted
  before notification, rate-limited per class); nothing touches tracks, analyzers or LiveKit.

## Schema

Additive, paired migrations `20261130090000_showcase_and_studio_floor` (SQLite and
PostgreSQL): `ShowcaseEntry`, `ShowcaseImage` (bytes), `MobilityAssessment`, `StudioSession`.
Production migration is a separate release step (`DEPLOYMENT.md`).

## Owner actions before publishing

1. Apply the migration with the documented release step.
2. Open Administration → Showcase → Coaches → **Start from current coaches**, then add the rest of
   the team with their photos. Add this month's achievers and challenge.
3. Optionally set `LANDING_STUDIO_ID` if the deployment hosts more than one studio.
4. The four coach photos in `public/coaches/` and `public/images/studio-founders.webp` were
   cropped from screenshots of the earlier site (about 435 px wide). Replace them with
   originals through Showcase for sharper cards.
5. Confirm the opening hours (`landing-content.ts` → `studioInfo.hours`, `openHour`,
   `closeHour`); the world clock and the assistant's "open now" use them.

## Verification

See the pull request for exact commands and results.

## Not verified

- Real phones, iPhone Safari and physical studio use (reception tablet, floor logging).
- PostgreSQL migration (CI `postgres-coaching` job) and hosted email.
- WhatsApp deep links open the WhatsApp app or web on the visitor's device; delivery is outside
  the app.
- Nutrition presets and the mobility score are coaching aids with approximate values, not
  medical or clinical measures.
