# Project

Geez Squad is a fitness studio management and online coaching web app: a public landing site and
on-device fitness check, a role-aware coaching workspace, live video classes with on-device pose
counting, and a studio back office (members, memberships, payments, attendance, classes, staff,
equipment, reception, community, nutrition, reports).

## Roles and access

| Actor               | Gets                                                                                                                                | Never gets                              |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| Public visitor      | Landing, `/scan`, `/demo`, assistant, public coach directory, showcase                                                              | Any workspace data                      |
| Trainee             | Own workouts, nutrition, bookings, reports, community/DMs with coach, live classes they are enrolled in                             | Other trainees' data, studio management |
| Coach               | Assigned trainees from the assignment date, classes they host, floor/logbook, nutrition only when shared, reports for their classes | Studio admin settings, payroll          |
| Admin (incl. owner) | Studio operations, team, classes, resources, reception grants, showcase, site traffic                                               | Platform-operator actions               |
| Owner               | Admins' rights plus payroll, ownership transfer, studio closure                                                                     | Other studios                           |
| Reception staff     | Member visits and, with a grant, class bookings                                                                                     | Coaching, payroll                       |
| Platform operator   | Approve/reject studio creation requests (allow-listed, verified email)                                                              | Studio content by default               |

Access is decided from the database on every request: `StudioRoleGrant`, `Membership`,
`PrimaryCoachAssignment`, `StudioMember.status` and active `MemberTerm`. Job titles shown in the
UI grant nothing. One studio per account is enforced by the product.

## Stack

Next.js 16.4.6 (App Router, Turbopack) - React 19.3.1 - TypeScript 5.9 - Prisma 6.19.3 -
Better Auth 1.7.29 - LiveKit (client 2.26, server SDK 2.20) - MediaPipe Tasks Vision 0.10.35 -
Stripe 23.2 - zod 4.6 - nodemailer 10. Node ^22.22.0. SQLite locally, PostgreSQL in production.

## Architecture

```
public pages (/ /coaches /scan /demo /login)     PWA (manifest, sw.js)
        |                                              |
        v                                              v
/app workspace (server component loads authorized data -> client views)
/studio/[id] live room (server authorizes -> client room)
        |
        v
API: 49 route handlers + /api/command dispatcher
  requireUser -> requireStudio(admin|coach) -> requireTraineeAccess / participation / classPermissions
  zod validation, origin check, rate limit, safeError, audit events, Prisma only
        |
        v
src/lib domain services (access, studio ops, bookings, lifecycle, reports, nutrition,
community, metrics, pose engine) -> Prisma -> SQLite / PostgreSQL
        |
        +--> LiveKit (video rooms, tokens, data notifications)
        +--> SMTP / Resend (transactional email)
        +--> OpenAI (optional meal-photo suggestions; explicit consent header)
```

| Layer          | Location                                               | Rule                                                                |
| -------------- | ------------------------------------------------------ | ------------------------------------------------------------------- |
| Routes / pages | `src/app`                                              | Server components authorize; `src/proxy.ts` sets the page CSP       |
| UI             | `src/components`                                       | Renders what the server allowed; never the source of permission     |
| API            | `src/app/api`                                          | Auth, validate, rate limit, scope, audit, `safeError`               |
| Domain         | `src/lib`                                              | Pure policy plus server services; access helpers live here          |
| Data           | `prisma`                                               | Schema is the source; PostgreSQL schema is generated and gitignored |
| Camera         | `src/components/camera-analyzer.tsx`, `src/lib/pose-*` | All inference on device                                             |

## Domain map

| Domain                   | Core files                                                                                                               | API                                                                          |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------- |
| Auth, sessions           | `auth.ts`, `security.ts`, `origins.ts`, `email-policy.mjs`                                                               | `/api/auth/[...all]`                                                         |
| Workspace                | `workspace.ts`, `components/workspace.tsx`                                                                               | `/api/workspace`                                                             |
| Studio operations        | `studio-operations.ts`, `studio-operations-server.ts`, `studio-bookings.ts`                                              | `/api/studio-operations`, `/api/studio-team/*`                               |
| Memberships and payments | `studio-operations.ts`, `StudioPayment`, `MemberTerm`                                                                    | `/api/studio-operations`                                                     |
| Classes and bookings     | `class-lifecycle.ts`, `class-completion.ts`, `studio-bookings.ts`                                                        | `/api/command`, `/api/my-bookings`                                           |
| Reception                | `studio-check-in.ts`                                                                                                     | `/api/reception`, `/api/my-studio`                                           |
| Live coaching            | `member-access.ts`, `class-completion.ts`, `video-grants.ts`                                                             | `/api/video/token`, `/api/classes/[id]`, `/api/metrics`, `/api/command`      |
| Counting                 | `pose-engine.ts`, `exercise-profiles.ts`, `pose-continuity.ts`, `pose-joints.ts`, `rep-events.ts`, `tracking-metrics.ts` | `/api/workout-sets`                                                          |
| Reports                  | `session-report.ts`, `report-server.ts`, `report-email.ts`, `corrective-plan.ts`                                         | `/api/session-reports`, `/api/weekly-report`                                 |
| Nutrition                | `nutrition.ts`, `nutrition-access.ts`, `food-model.ts`, `meal-plan.ts`, `energy-server.ts`                               | `/api/nutrition`, `/api/nutrition/photo`                                     |
| Community and DMs        | `community.ts`, `community-access.ts`, `voice-note.ts`                                                                   | `/api/community`, `/api/messages`, `/api/messages/voice`                     |
| Feedback                 | `feedback.ts`, `feedback-insights.ts`                                                                                    | `/api/feedback`                                                              |
| Studio lifecycle         | `studio-lifecycle.ts`, `studio-lifecycle-policy.ts`                                                                      | `/api/studio-requests`, `/api/studio-ownership`, `/api/studio-join-requests` |
| Showcase / landing       | `showcase.ts`, `showcase-server.ts`, `landing-content.ts`, `landing-videos.ts`                                           | `/api/showcase*`, `/api/site-*`                                              |
| Billing                  | `billing-policy.ts`, `billing-entitlement.ts`                                                                            | `/api/billing`, `/api/billing/webhook`                                       |
| Assistant                | `assistant-flow.ts`, `challenge-pass.ts`, `studio-time.ts`                                                               | none (pure)                                                                  |
| Body scan                | `body-check.ts`, `scan-coach.ts`, `components/body-scan/*`                                                               | none (on-device)                                                             |

## Live coaching and counting

Observation path: camera -> captured bitmap -> MediaPipe worker (or Safari browser task) ->
continuity/joint validation -> exercise geometry -> per-limb state machine -> rep events ->
metrics + summaries -> HTTP poll -> coach room. Only summaries leave the device; video runs on
LiveKit.

- 53 exercises: 25 automatic-beta profiles, the rest manual or timed.
- One person per camera, one inference in flight. Live classes are 1-on-1 by default and never exceed 5 trainees.
- Reps count at 65% of the coach-approved range (`PARTIAL_REP_REACH`); mostly-invalid cycles are
  rejected as a different movement. Rule version is `profile-v12`.
- Consent is recorded server-side (`Enrollment.consentAt`); summaries depend on it, not on video.
- Trainee view is a plain video call; counting assists the coach, who can correct sets
  (append-only `WorkoutCorrection`).
- Class lifecycle: start/pause/resume/end/cancel, revision + control sequence reconciliation,
  abandoned classes auto-complete (host absent 10 min, overrun +60 min, hard cap 3 h).

## Records and privacy

- Workout sets are idempotent by `(userId, clientId)`; corrections keep the original measurement,
  author and reason; effective totals are derived.
- Nutrition is private: a coach reads it only when the member shares; coaches may still log meals
  for assigned members (`loggedById`).
- Reports: trainee, class host or admin; health data and phone only for the trainee, admin or
  current primary coach.
- Messages: class chat is scoped to the class; DMs require a current coach-trainee relationship.
- Retention: expired sessions/verifications/invitations and 1-day rate-limit rows are pruned daily;
  live metrics after 7 days; class messages after 90 days; webhook events 30 days; audit events
  400 days (`AUDIT_RETENTION_DAYS`); anonymous site events 400 days. Direct messages, voice notes,
  saved sets, check-ins and nutrition entries persist until account/studio deletion.
- Account deletion requires the password, blocks open studio owners and active subscriptions, and
  keeps studio-owned records unlinked. A closed studio is re-pointed to a credential-less
  placeholder owner.

## UI system

The public landing page defaults to light and remembers a dark preference. The workspace uses white surfaces, ink primary, volt lime accent, graphite live room. `src/app/tokens.css`
defines tokens; `theme.css` owns shared component look; live-room geometry lives in
`meeting-workspace.module.css`, practice in `camera-practice.module.css`. Use
`src/components/primitives/` and `src/components/ui.tsx`. Keep `contain` sizing, safe areas,
44 px controls, visible focus, stable video DOM nodes, and check phone, desktop and short
landscape.

## Numbers

- Run `node agent-context/query.mjs stats` for indexed source, API route and Prisma model counts. Use `node agent-context/generate.mjs --check` to detect inventory drift.
- 27 migration directories per provider (the init name differs; the other 26 are paired).
- 119 unit test files, 38 Playwright specs, 8 API integration suites.

## Out of scope for this phase

Native apps, wearables, class recording, and new billing products unless requested. Automatic pose
profiles stay beta until consented physical-device validation passes.
