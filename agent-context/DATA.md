# Data

`prisma/schema.prisma` is the source of truth (59 models). Local and test use SQLite; production
uses PostgreSQL. The PostgreSQL schema is generated from it by `scripts/postgres.mjs` into
`prisma/postgres/schema.prisma`, which is gitignored and must never be edited.

## Changing the schema

1. Edit `prisma/schema.prisma` (additive: new model, column, index or relation).
2. Add a migration directory with the SAME name in both providers:
   `prisma/migrations/<timestamp>_<name>/migration.sql` and `prisma/postgres/migrations/<timestamp>_<name>/migration.sql`.
   Never edit an applied migration.
3. `prisma generate` (SQLite client), then `npm run db:postgres:generate` when relevant.
4. Verify: `npm run typecheck`, the schema/health tests, and the PostgreSQL rehearsal in CI.
5. Never run `prisma migrate reset` or `prisma db push`.

`prisma migrate diff --from-migrations prisma/migrations --to-schema-datamodel prisma/schema.prisma --shadow-database-url <file>` currently reports no difference: the SQLite migrations reproduce the schema exactly.

## Model groups

| Group                     | Models                                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Auth and account          | `User`, `Account`, `Session`, `Verification`, `RateLimit`, `BillingSubscription`, `WebhookEvent`, `Invitation`                                                                             |
| Studio core               | `Studio`, `StudioMember`, `StudioJoinRequest`, `Membership`, `StudioRoleGrant`, `StudioTeamRequest`, `StudioRequest`, `CustomExercise`, `ShowcaseEntry`, `ShowcaseImage`                   |
| Money                     | `MembershipOffer`, `MemberTerm`, `StudioPayment`                                                                                                                                           |
| Classes and records       | `StudioClass`, `StudioBooking`, `ClassSession`, `Enrollment`, `SessionReminder`, `Message`, `Metric`, `WorkoutSummary`, `WorkoutSet`, `WorkoutCorrection`, `WorkoutPlan`, `PlanAssignment` |
| Attendance and operations | `StudioAttendance`, `StudioEnquiry`, `StudioStaff`, `StaffDay`, `StaffPay`, `StudioAsset`, `AssetService`                                                                                  |
| Community                 | `CommunityPost`, `CommunityReaction`, `CommunityComment`, `Challenge`, `ChallengeLog`, `DirectMessage`, `VoiceNote`                                                                        |
| Coaching records          | `CheckIn`, `NutritionProfile`, `NutritionEntry`, `MobilityAssessment`, `StudioSession`, `PrimaryCoachAssignment`, `CoachAssignmentHistory`                                                 |
| Feedback                  | `ClientFeedback`, `ClientFeedbackTag`, `CoachFeedbackResponse`                                                                                                                             |
| Analytics and audit       | `SiteEvent`, `AuditEvent`                                                                                                                                                                  |

## Rules and gotchas

- **Statuses are strings**, not enums: `Studio.status` (`active|closed`), `StudioMember.status`, `MemberTerm.status`, `ClassSession.status` (`scheduled|live|completed|cancelled`), `StudioRoleGrant.status` (`active|suspended|revoked`), `StudioBooking.status`, `StudioRequest.status`. Validate in zod.
- **The studio is the tenant.** Almost every operational table carries `studioId`; queries filter by it.
- **Cascades matter.** `Studio.owner -> User` is `onDelete: Cascade`, so deleting a user deletes their studio. Account deletion blocks open-studio owners and re-points a closed studio to a placeholder owner. `StudioMember.userId` is `SetNull`; most studio records cascade with the studio.
- **Ids:** `cuid()` by default; some rows use client-generated ids (`WorkoutSet.clientId` unique per user, `WorkoutCorrection.id`, `StudioPayment.id`, `NutritionEntry.id`).
- **JSON columns:** `WorkoutPlan.blocks`, `ClassSession.workoutSnapshot`, `ClassSession.liveTarget`, `Metric.measurement`, `WorkoutSet.measurement`, `CheckIn.journal`, `NutritionProfile.weeklyMeals`, `StudioSession.exercises`, `MobilityAssessment.scores`, `AuditEvent.detailsJson`. Validate on write; treat as untrusted on read.
- **One studio per owner:** `Studio.ownerId @unique`; one membership per user per studio (`@@unique([studioId, userId])`).
- **Unique keys that prevent duplicates:** `WorkoutSet @@unique([userId, clientId])`, `SessionReminder @@unique([enrollmentId, kind, startsAt])`, `StudioBooking @@unique([classId, memberId])`, `Session.token`, `RateLimit.key`, `Invitation.codeHash`.
- **Strings are DAYS in studio time (IST)**: `MemberTerm.startsOn/endsOn`, `StudioAttendance.date`, `StudioSession.date`, `CheckIn` timestamps are `DateTime`. Compare dates as `YYYY-MM-DD`.

## Retention

| Data                                                                     | Kept                                        |
| ------------------------------------------------------------------------ | ------------------------------------------- |
| Expired sessions, verifications, invitations; rate-limit rows idle 1 day | Pruned daily by `/api/retention`            |
| `Metric` (latest live summary)                                           | 7 days after last update                    |
| Class `Message`                                                          | 90 days                                     |
| `WebhookEvent`                                                           | 30 days                                     |
| `AuditEvent`                                                             | 400 days (`AUDIT_RETENTION_DAYS`, floor 90) |
| `SiteEvent`                                                              | 400 days                                    |
| DMs, voice notes, saved sets, check-ins, nutrition, payments, attendance | Until account or studio deletion            |

## Commands

`npm run db:setup` - apply migrations. `npm run db:generate` - generate the SQLite client.
`npm run db:postgres:generate` / `db:postgres:migrate` / `db:postgres:check` - PostgreSQL schema,
migrations and readiness. `npm run db:roles:rehearse` - role migration rehearsal.
`npm run db:restore:rehearse` - backup/restore rehearsal.
