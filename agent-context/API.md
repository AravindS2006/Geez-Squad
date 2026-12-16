# API

49 route handlers under `src/app/api`. Every one is wrapped in `loggedRoute`, which adds
`X-Request-ID`, `Cache-Control: private, no-store` and request logging.

## Conventions

- **Auth:** `requireUser()` reads the session from the database. `{ freshSession: true }` disables the cookie cache and is required for sensitive mutations. `requireSessionUser()` is identity-only for high-frequency polls; callers must still authorize from the database.
- **JSON bodies:** `readJson(request)` = origin check + `application/json` + 16 KB streamed cap + JSON parse. Binary bodies call `checkOrigin` themselves.
- **Errors:** `safeError(error)` -> `{ error, requestId, code? }`; unknown errors are generic 500s.
- **Rate limits:** per user, action and minute, stored in `RateLimit`; some routes use a local in-memory pre-filter.
- **Cron:** `Authorization: Bearer <CRON_SECRET>`, constant-time compare, 401 when the secret is unset.
- **Responses:** most return JSON; private data uses `private, no-store`.

## Routes

| Route                           | Methods   | Auth / scope                                                | Validation and limits                                                               |
| ------------------------------- | --------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `/api/account`                  | POST      | `requireUser` fresh                                         | strict zod `{action:'delete', confirm:'DELETE', password}`; 5/min; password re-auth |
| `/api/auth/[...all]`            | GET, POST | Better Auth                                                 | Better Auth's own schemas, origin checks and rate limits                            |
| `/api/billing`                  | POST      | user fresh + studio admin                                   | `{action:'checkout'\|'portal'}`; 5/min; Stripe configured                           |
| `/api/billing/webhook`          | POST      | Stripe signature                                            | idempotent by event id; transaction                                                 |
| `/api/check-ins`                | GET       | user + coach studio                                         | `date` within 30 studio days                                                        |
| `/api/classes/[id]`             | GET       | identity-only session, then class permissions or enrollment | coaching client v2 header for newer exercises                                       |
| `/api/client-errors`            | POST      | origin; session optional                                    | bounded 8 KB body; 20/min per user and address, 300/min anonymous                   |
| `/api/coaching-health`          | POST      | user                                                        | strict event enum; 12/min                                                           |
| `/api/command`                  | POST      | user fresh                                                  | `commandSchema`; per-action auth and per-class limits (see below)                   |
| `/api/community`                | GET, POST | user + studio community                                     | `communityCommandSchema`; 20-120/min by action                                      |
| `/api/exercises`                | POST      | user                                                        | 20/min; coach creates (200 studio max), admin rollout flags                         |
| `/api/export`                   | GET       | user fresh                                                  | 3/min; returns only the caller's data                                               |
| `/api/feedback`                 | GET, POST | user + community                                            | `feedbackCommand`; 40/min; trainee session access or coach reply scope              |
| `/api/health`                   | GET       | public                                                      | overall status; per-dependency detail only with `HEALTH_CHECK_TOKEN`                |
| `/api/messages`                 | GET, POST | user + community                                            | `messageSendSchema`; 60/min; peer relationship rechecked                            |
| `/api/messages/voice`           | GET, POST | user + community; origin on POST                            | fixed 16 kHz mono PCM, max 960,000 bytes; 8/min                                     |
| `/api/metrics`                  | POST      | user (cookie cache allowed)                                 | `metricSchema`; enrollment + consent + participation; physical plausibility bounds  |
| `/api/my-bookings`              | GET, POST | user                                                        | `{classId, action}`; 20/min; booking/membership checks                              |
| `/api/my-membership`            | GET       | user                                                        | own member records                                                                  |
| `/api/my-studio`                | GET, POST | user                                                        | 8/min; 4-digit daily check-in code                                                  |
| `/api/nutrition`                | GET, POST | user + nutrition access                                     | `nutritionCommandSchema`; 60/min; journal limits 100/day                            |
| `/api/nutrition/photo`          | POST      | user; origin                                                | `x-meal-consent: openai`; JPEG magic; 1 MB; 4/min; needs `GEEZ_MEAL_PHOTO_KEY`      |
| `/api/reception`                | GET, POST | user + verified reception staff                             | `q` <= 100 chars; 90/min; booking grant for class changes                           |
| `/api/retention`                | GET       | CRON_SECRET                                                 | batched pruning with a time budget                                                  |
| `/api/session-reminders/cron`   | GET       | CRON_SECRET                                                 | sends due reminders when enabled                                                    |
| `/api/session-reports`          | GET, POST | user                                                        | class report scope; 20/min; email needs delivery                                    |
| `/api/showcase`                 | GET, POST | user + studio admin                                         | `showcaseCommandSchema`; 60/min; 60 entries/kind; 240 images/studio                 |
| `/api/showcase/images`          | POST      | admin; origin                                               | JPEG/PNG/WebP magic match; 450 KB; 20/min                                           |
| `/api/showcase/images/[id]`     | GET       | public if a published entry uses it, else admin             | id format checked                                                                   |
| `/api/site-analytics`           | GET       | admin                                                       | 40/min; own studio only                                                             |
| `/api/site-events`              | POST      | anonymous; origin                                           | beacon schema; bot/DNT filters; per-address + shared caps                           |
| `/api/studio-floor`             | GET, POST | user + member coaching                                      | `studioFloorCommandSchema`; 60/min; dates within 30 days                            |
| `/api/studio-join-requests`     | GET, POST | user                                                        | `{requestId, action}`; 10/min; verified email; matching member                      |
| `/api/studio-operations`        | GET, POST | admin                                                       | `operationsSchema`; 60/min; every id scoped to the studio                           |
| `/api/studio-ownership`         | GET, POST | user                                                        | `studioOwnershipCommand`; 5/min; password re-auth                                   |
| `/api/studio-requests`          | GET, POST | user                                                        | `studioRequestCommand`; 5/min submit/withdraw, 30/min review; operator check inside |
| `/api/studio-resources`         | GET, POST | admin                                                       | `resourceCommand`; 60/min; owner-only pay                                           |
| `/api/studio-team`              | GET, POST | admin                                                       | `teamCommand`; 20/min                                                               |
| `/api/studio-team/classes`      | GET, POST | coach                                                       | `{classId, action}`; 20/min; host or admin                                          |
| `/api/studio-team/requests`     | GET, POST | user                                                        | `{requestId, action}`; 10/min; verified email                                       |
| `/api/studio-team/trainees`     | GET, POST | coach                                                       | `{memberId, goal, note}`; 20/min; assigned in-person member                         |
| `/api/trials`                   | POST      | anonymous; origin                                           | `trialSchema`; 5/min per address, 60/min shared; deduped enquiry                    |
| `/api/video/token`              | POST      | user fresh + class access                                   | `{classId}`; 10/min; participation + consent; 5-minute LiveKit token                |
| `/api/weekly-report`            | GET, POST | user                                                        | report scope; 10/min; staff-only email                                              |
| `/api/weekly-report/cron`       | GET       | CRON_SECRET                                                 | weekly emails when enabled                                                          |
| `/api/workspace`                | GET       | user                                                        | authorized workspace payload                                                        |
| `/api/workout-history`          | GET       | user                                                        | 30/min; visibility scope; cursor pagination; bounded totals                         |
| `/api/workout-sets`             | POST      | user                                                        | `workoutSetSchema`; 30/min; idempotent by clientId; class checks                    |
| `/api/workout-sets/corrections` | GET, POST | user                                                        | 20/min; class manager or history visibility; plausibility bounds                    |

## `/api/command` actions (18)

| Action                    | Who                              | Key rule                                                              |
| ------------------------- | -------------------------------- | --------------------------------------------------------------------- |
| `onboard`                 | Any user with `role='unset'`     | Sets name, trainee role, consent version                              |
| `invite`                  | Studio admin                     | 192-bit code, stored hashed, 7-day expiry                             |
| `acceptInvite`            | Set-up user                      | Invitation email must equal the account email                         |
| `savePlan` / `deletePlan` | Coach                            | Own plan, or any studio plan for an admin                             |
| `assignPlan`              | Coach                            | Assigned trainee in the same studio                                   |
| `coachNote`               | Coach                            | Assigned trainee; admin note vs primary-coach note                    |
| `checkIn`                 | Any set-up user                  | One per studio day; journal normalized                                |
| `createClass`             | Coach                            | Participants in studio, participation, capacity, host availability    |
| `updateClass`             | Host or admin                    | `expectedVersion` optimistic lock; revision increment                 |
| `clientProfile`           | Coach                            | Assigned trainee; expected name/goal guard                            |
| `removeClient`            | Admin                            | Revokes membership, assignments, future enrollments, audit            |
| `classControl`            | Class manager                    | start/pause/resume/end/cancel/exercise/target; LiveKit room lifecycle |
| `consent`                 | Enrolled trainee                 | Records `consentAt` once                                              |
| `muteParticipants`        | Class manager                    | LiveKit microphone mute                                               |
| `help`                    | Trainee requests; manager clears | Target must be enrolled                                               |
| `message`                 | Participant                      | Chat/cue; private cue only by the coach; recipient validation         |
| `profile`                 | Self                             | Own name and goal only                                                |
