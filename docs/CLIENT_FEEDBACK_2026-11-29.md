# Client feedback release: 29 November 2026

Geez Squad (Saligramam, Chennai) reviewed the app and asked for a different product focus.
This release implements that feedback. It is the source of truth for the new contracts;
`AI_HANDOFF.md` links here.

## What the studio asked for, and what "done" means

| Request | Done means | Where |
| --- | --- | --- |
| Mobility-led training (duck walk and similar) alongside workouts | Mobility drills in the catalog, a mobility-first starter plan, mobility-first landing story and corrective plans | `exercise-library.ts` (17 new manual/timed drills), `catalog.ts`, `corrective-plan.ts`, landing |
| Normal video call for trainees, 1-on-1 first, at most 5 per session | New sessions default to 1-on-1; the server rejects more than 5 trainees; the trainee's live view shows no skeleton or pose readouts | `class-policy.ts` (`MAX_CLASS_CLIENTS = 5`), `session-form.tsx`, `camera-analyzer.tsx` (`discreet`), `meeting.css` |
| Detailed coach report after each session, shared by email or WhatsApp | Per-trainee report with performance, estimated calories, progress vs the previous session, form and range estimates, weak spots and a corrective plan; branded email; WhatsApp link; print/PDF; assign the plan | `session-report.ts`, `report-server.ts`, `report-email.ts`, `/api/session-reports`, `session-reports.tsx` |
| Weekly trainee progress report | Weekly view with improvements, weak spots and corrective drills to practice; email on demand; optional Monday email | `/api/weekly-report`, `/api/weekly-report/cron`, `weekly-report.tsx` |
| Count imperfect reps (60–70% form) | A rep that reaches 65% of the range counts, flagged partial; a rep mostly in a wrong position (a different movement) still does not | `pose-engine.ts` (`profile-v12`, `PARTIAL_REP_REACH`) |
| Remove the robotic voice | No speech synthesis anywhere; optional rep sound, off by default | `camera-analyzer.tsx`; `voice-coach.ts` deleted |
| Landing page that amazes | Five animated circles above the wordmark (gear, fuel and mood sets), a logo that adapts to time of day, time zone and festivals, mobility-first method with an animated movement explorer, 1-on-1 story, coach showcase with branded poster mockups, bios and socials, monthly challenge and achievers, community preview, visit section | `src/app/page.tsx`, `src/components/landing/*`, `brand-moments.ts`, `landing-content.ts` |
| Interactive community | Studio feed (wins, progress, questions, staff announcements), reactions, comments, pinning, challenges with self-logged progress and leaderboards | `/api/community`, `community.tsx`, `community-access.ts` |
| Dedicated chat with clients | Private messages: trainee ↔ their coach and admins; coach ↔ assigned trainees | `/api/messages`, `messages.tsx` |
| Corrective workouts from previous mistakes | Weak spots map to mobility-first corrective drills, shown in both reports and assignable as the next plan | `corrective-plan.ts` |

## Contracts that changed

- **Counting (`profile-v12`)**: reach 65% of the coach-approved range to count. A rep
  is rejected as a different movement only when over 35% of it is in an invalid position
  and it ends invalid, or when 60% or more of it is invalid (`WRONG_MOVEMENT_SHARE`), so
  brief landmark noise on a slow device never costs a rep. Shortfalls count as partial
  (`partialReps`) and lower rep quality. Too-fast reps (under `FAST_REP_SHARE` of the
  minimum duration) and mostly-invalid cycles are rejected. The synthetic regression table
  in `tests/pose-regression.test.ts` was re-derived for v12. It is still synthetic, not
  accuracy evidence.
- **Live sessions**: 1 trainee by default, 5 maximum. The 36-tile gallery code remains for
  legacy sessions only.
- **Calories**: shown only in reports, as a labeled MET estimate (movement group ×
  bodyweight from the latest check-in, or 65 kg assumed × active time).
- **Authorization**:
  - Session reports: the trainee, the class host coach or an admin. Check-in data and phone
    only for the trainee, an admin or the current primary coach.
  - Weekly reports: the trainee, their primary coach or an admin. Anyone else gets 404.
  - Community: studio-scoped.
  - Messages: access is rechecked on every read and send, so reassignment ends the old
    coach's access.

## Schema

Additive, paired migrations `20261129120000_community_and_messages` (SQLite and
PostgreSQL): `CommunityPost`, `CommunityReaction`, `CommunityComment`, `Challenge`,
`ChallengeLog`, `DirectMessage`. Production migration is a separate release step
(`DEPLOYMENT.md`).

## Owner actions before publishing

1. Replace the **sample coaches and achievers** in `src/lib/landing-content.ts` with real
   names, bios, photos (`public/coaches/`) and handles. Until then the page shows a
   "Sample profile" tag on each.
2. Set the studio **WhatsApp number** (`studioInfo.whatsapp`) and confirm the **opening
   hours** (taken from a public listing and not yet verified).
3. To send weekly emails, set `WEEKLY_REPORT_EMAILS=on` and `CRON_SECRET`, with SMTP or
   Resend configured. The cron runs Mondays at 02:17 UTC (07:47 IST).
4. Apply the new migration to production with the documented release step.
5. Preview festival logos with `/?moment=diwali` (also `pongal`, `holi`,
   `independence-day`, `new-year`, …) or a time of day (`/?moment=dawn`). Diwali and Holi
   dates are listed for 2026–2028 in `brand-moments.ts`. Add later years when they are
   published.

## Verification

See the pull request for the exact commands and results. In short: typecheck, lint (72
warnings, the same as the base commit), format, unit tests, all isolated-runner API suites
including the new `reports` suite, the affected e2e specs, the accessibility scan, axe on
the new views, and the production build.

## Not verified

- Real phones, real cameras and physical rep-counting accuracy. Partial-credit thresholds
  come from the studio's 60–70% request, not from physical trials.
- PostgreSQL migration (CI job), hosted email delivery and the cron on Vercel.
- The studio's Instagram (`geezsquad2.0`). It was not reachable from the build
  environment, so the landing copy follows the studio's written description.
