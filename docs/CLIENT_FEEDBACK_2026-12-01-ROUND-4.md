# Client feedback, round 4: 1 December 2026

Fourth round, on top of `CLIENT_FEEDBACK_2026-11-30-ROUND-3.md`. Where they disagree, this one
wins.

## What was asked, and what "done" means

| Request | Done means | Where |
| --- | --- | --- |
| Cut the traffic dashboard to the visitor count | Administration → **Site visitors** shows three numbers only: today, the last 7 days and the last 30 days, with one line on how they are counted. The page sends **one** beacon per page view (no section, ping, engaged-time, lead, video or assistant events) and the server stores only the studio day, the page and the anonymous daily key; referrer, campaign, device, country and time zone are no longer stored. A person counts once per day across pages; Google's inspection tool is now treated as a bot | `site-analytics.ts`, `site-analytics-server.ts`, `site-tracker.tsx`, `site-traffic.tsx`, `/api/site-events`, `/api/site-analytics` |
| `PHOTO-2023-11-14-12-00-10` crops both faces | Gallery photos take an optional `focus` (CSS `object-position`, also used as the zoom origin). That photo uses `50% 8%`, so both faces stay in frame on the large stage (with the slow zoom) and in its thumbnail | `landing-content.ts` (`GalleryShot.focus`), `landing/studio-gallery.tsx` |
| LiveKit usage and deployment cost | `DEPLOYMENT_COSTS.md`: what the live room publishes and subscribes, per-session participant minutes and data, LiveKit plans by session volume, Vercel, Neon and email, measured landing-page transfer, and 10,000 visits a month with videos on Vercel versus Cloudflare R2 | `docs/DEPLOYMENT_COSTS.md` |
| Remove unwanted code | Deleted: the old traffic dashboard (report builder, funnel, sources, heatmap, videos, insights), `site-track.ts` and its calls in the assistant and story player, the old floor-session logger (replaced by the logbook), six unused exports, unused CSS (`.aboutPhoto`, `.customRow`), `scripts/check-camera.mjs` (ad-hoc, Edge-only), `scripts/generate-postgres-migration.mjs` (regenerated the initial migration, which the schema rules forbid) and the unused 2.4 MB `public/images/studio-hero.png`. Pose evaluation tools (`pose-replay.ts`, `pilot-evaluation.ts`) stay: the release gates use them | see the pull request |
| Pose detection: keep it, but only as the coach's assistant, invisible to the trainee, with counts the coach can correct | **Live room:** the trainee sees a plain video call: no count, countdown, Go, set buttons, rest timer, cue card, settings or tracking wording, and no rep sound. Sets arm by themselves while the session runs and the camera is ready (the usual start-position check still applies), so counting never needs the trainee. Limb exercises without a coach-chosen mode use alternating. **Coach:** the trainee details show "Assistant count" and a **Counts** list of that trainee's sets in this session with a stepper to fix each one. A fix is an append-only correction (original count, coach and reason kept); reports use the fixed number. The coach who hosts the class can correct even when another coach is the primary coach. **Practice:** trainees practise with manual and timed logging only; coaches keep camera practice to try the assistant. Trainee reports no longer show the form estimate or camera wording; coaches still see them | `camera-analyzer.tsx` (auto-arm, silent), `meeting.css` (discreet hides), `count-corrections.tsx`, `coach-monitor.tsx`, `class-set-access.ts`, `/api/workout-sets/corrections` (GET list, POST host-coach path), `camera-practice.tsx`, `weekly-report.tsx`, `session-reports.tsx`, `report-email.ts` |
| AI that calculates calories and nutrition from workouts and the diet journal; better journaling | **Food model** (`food-model.ts`): about 100 South Indian and gym foods with per-serving kcal, protein, carbs, fat and fibre; reads plain words ("2 idli, 1 cup sambar, filter coffee", "chicken breast 150g", "1 scoop whey", "2 glasses of water") including local names, plurals and small typos; tea or coffee "with milk" stays one drink; anything it does not know is listed, never guessed. **Workout energy model** (`coach-logbook.ts`): MET by exercise group × time from sets (tempo per rep, holds, both sides) plus rest at light activity × body weight. **Journal:** "Write what you ate" box with a live breakdown and meal guess; the calorie tracker shows training calories burned and the net for the day. **Weekly report:** coached sessions (online and studio, minutes, kcal, mobility minutes, most worked) and food (days logged, kcal and protein a day against target or 1.6 g/kg, plain-language insights). Deterministic, no API key, no per-use cost | `food-model.ts`, `food-writer.tsx`, `coach-logbook.ts`, `energy-server.ts`, `nutrition-manager.tsx`, `calorie-tracker.tsx`, `session-report.ts` (`weekNutrition`, weekly `logbook`), `report-server.ts` |
| Replace the coaches' paper notebook for online clients | **Coach logbook** (the former Studio floor, same view id): per member, **Log session** for online (video call, phone, WhatsApp) or in-studio work, today or any day in the last 30. Write it like a notebook ("cat cow 10, 90/90 switch 2x8 each side, goblet squat 3x12 16kg, plank 3x45s") and **Turn into sets**; unread lines are listed. It remembers: **Repeat** the last session, the trainee's last sets beside each exercise and the next small step (double progression) one tap away. Sets take reps or seconds, load and "each side"; body weight (pre-filled from the last session or check-in), session length and a live calorie estimate. **Food**: the coach logs meals in plain words into the member's journal ("logged by your coach"). Online sessions are not studio visits | `coach-logbook.tsx`, `studio-floor.tsx`, `studio-floor.ts`, `/api/studio-floor` (`mode`, `bodyweightKg`, `meal`, `removeMeal`) |

## Contracts

- **Nutrition privacy (changed at the studio's request):** an assigned primary coach or an
  admin can always **log** meals for a member (`/api/studio-floor` `meal`). A coach still
  **reads** only the meals coaches logged, plus the member's own entries and targets when the
  member shares the journal. Coaches can neither edit nor remove a member's own entries.
  `NutritionEntry.loggedById` records who logged it; the API exposes only `byCoach`.
- **Counting assistant:** automatic counts stay monotonic; coach fixes are append-only
  `WorkoutCorrection` rows. Class managers (host coach or admin) can list and correct a
  class's sets for an enrolled trainee; anyone else gets 404. The trainee's one-time join
  consent and the privacy and terms pages still disclose the assistant.
- **Estimates:** calories burned, food values and protein targets are estimates for coaching
  conversations, labelled as such; not medical or dietetic measures.
- **Schema (additive, paired):** `StudioSession.mode` (default `studio`),
  `StudioSession.bodyweightKg`, `NutritionEntry.loggedById`
  (`20261201120000_coach_logbook`).

## Owner actions

1. Check the cost assumptions in `DEPLOYMENT_COSTS.md` against the providers' own pricing
   pages (they could not be fetched when it was written) and confirm the Vercel plan is Pro.
2. Plan the Neon Launch plan before traffic grows: the Free plan suspends compute when its
   hours run out.

## Not verified

- Real phones and real LiveKit rooms (the browser tests use a synthetic camera and no
  LiveKit). The assistant's accuracy on real mobility work is not measured; coaches correct.
- Food values against a dietitian's analysis; they are typical servings.
- PostgreSQL (the CI job runs the paired migration).
