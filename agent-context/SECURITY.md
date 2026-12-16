# Security

## Trust model

The browser is untrusted. Every request is authorized again on the server from the database. The
only unauthenticated mutations are Better Auth endpoints (origin-checked), the Stripe webhook
(signature-checked), public trial requests and error/site beacons (rate-limited), and cron routes
(bearer secret).

## Authentication

- Better Auth, email + password, min 12 chars, `requireEmailVerification` when delivery is enabled
  (and always on Vercel), DB-backed rate limits (8 sign-in, 5 sign-up, 3 reset/verification per
  minute), 7-day sessions, 60-second signed cookie cache.
- `requireUser()` reads the session from the database by default; only the metrics heartbeat
  accepts the cookie cache. `requireSessionUser()` is identity-only for high-frequency polls and
  every caller still does database-backed permission checks.
- The session cookie is `SameSite=Lax`, HttpOnly by Better Auth defaults.
- Invitations: 192-bit code, stored as SHA-256, 7-day expiry, email must match the signed-in
  account. Password reset depends on verified email ownership.

## Authorization helpers (`src/lib`)

| Helper                                            | Use                                                                                   |
| ------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `studioAccess(userId, studioId?)`                 | Effective studio role: owner/admin/coach/trainee; closed studios deny everyone        |
| `requireStudio(userId, 'admin'                    | 'coach', studioId?)`                                                                  | Throw 403 unless that role is active in the studio |
| `requireTraineeAccess(actorId, studioId, userId)` | Admin, or the trainee's current primary coach from `assignedAt`                       |
| `coachTraineeWhere(studioId, actorId, admin)`     | The one trainee scope used by workspace, register and nutrition                       |
| `participation(studioId, userId, date)`           | Accepted membership + active member + active term (`requireParticipation` throws 403) |
| `classPermissions(item, userId)`                  | Class management: owner, active admin, or the host with an active coach grant         |
| `managesClassSets(tx, actorId, classId, userId)`  | Count corrections for a class                                                         |
| `requireCommunity(actorId, tx)`                   | Studio community membership                                                           |
| `requireMessagePeer(tx, access, actorId, peerId)` | Current coach-trainee relationship for DMs                                            |
| `requireNutritionAccess(actorId, userId, tx)`     | Self, or a coach/admin with `shareWithCoach`                                          |
| `requireMemberCoaching(actorId, memberId, tx)`    | Floor/logbook access to a member                                                      |
| `requireExercise(id, studioId)`                   | Built-in, or a custom exercise of that studio                                         |
| `requireOperator(actor)`                          | Platform operator: verified email on `PLATFORM_OPERATOR_EMAILS`                       |

Rule: a job title, `User.role` or a client flag never grants access. A revoked grant is final even
with a legacy `Membership` row.

## Request hardening

- `readJson(request)`: `checkOrigin` (must be a trusted origin), `application/json`, 16 KB cap.
- Binary uploads call `checkOrigin` themselves and stream with a hard byte cap.
- `rateLimit(userId, action, max, store)` writes one fixed-window row; `localRateLimit` is an
  in-memory pre-filter. Cron secrets use equal-length buffers + `timingSafeEqual` and fail closed
  when unset.
- `safeError(error)` returns request-id-tagged generic 500s; only `ApiError`/zod messages reach the client.
- Mutations write `AuditEvent`; no request bodies, cookies or passwords are logged.

## Secrets

`BETTER_AUTH_SECRET`, `CRON_SECRET`, `HEALTH_CHECK_TOKEN`, `LIVEKIT_API_KEY/SECRET`, `STRIPE_*`,
`RESEND_API_KEY`, `SMTP_*`, `GEEZ_MEAL_PHOTO_KEY`, database URLs. Only `.env.example` and
`.env.production.example` are tracked (blanks/placeholders). Never print values; check presence.
`production-config.mjs` rejects missing, placeholder, localhost, insecure or too-short values.

## Uploads and file serving

- Showcase images: declared type must be JPEG/PNG/WebP, magic bytes must match, 450 KB cap, stored
  as bytes, served with the sniffed type + `nosniff`; drafts are admin-only.
- Voice notes are fixed-format 16-bit PCM wrapped into WAV server-side (no client headers).
- The service worker caches no personal data.

## LiveKit

Server-issued 5-minute tokens, identity = user id, `canPublishData: false`, screen share only for
class managers, room names server-derived. Participation is rechecked before each token. Ending a
class commits first, then revokes tokens (bounded concurrency) and deletes the room; participant
sweeps remove ineligible identities. Data notifications carry no metrics and are validated by
class id, sequence and nonce.

## Headers and CSP

Nonce-based CSP per page request (`src/proxy.ts`): no `unsafe-inline` scripts, `strict-dynamic`,
`wasm-unsafe-eval`, `object-src 'none'`, `frame-ancestors 'none'`, `base-uri 'self'`,
`form-action 'self'`. API and static workers get the same policy without a nonce. Also HSTS, `X-Frame-Options: DENY`, `nosniff`, referrer policy and a camera/microphone-only permissions policy.

## Logging

`logEvent` keeps only allow-listed fields, scrubs configured secrets, redacts emails/tokens/URL
queries and keeps file:line stack frames. Client errors are pre-redacted, deduplicated and rate-limited.

## Privacy and retention

See `DATA.md`. Nutrition is private by default; reports are scoped to trainee/class manager/primary
coach; live sessions are never recorded.

## Open security items (from the repository audit)

Current full audit: `.opencode/audit/AUDIT_REPORT.md`; fix list: `.opencode/audit/FIX_PLAN.md`.
Still open on master:

1. Voice notes / DMs have no retention or storage quota (about 460 MB/hour possible per member).
2. Meal-photo processing sends a JPEG to OpenAI but the privacy page does not disclose it.
3. Pending workout saves in localStorage never expire, contrary to the privacy page.
4. `semver@7.8.5` ReDoS reaches the production tree via `next -> sharp`; bump it.
5. Low: non-constant-time 4-digit check-in code; hardcoded fallback HMAC secrets; a pose bitmap leak race; JSON columns cast without validation.
6. `tests/assistant-flow.test.ts` is locale-dependent (AM/PM casing).

Resolved and to be kept that way: `trustedOrigins` is exactly `allowedOrigins()` (no wildcards).

## Rules for agents

Never weaken an authorization check, widen trusted origins, log secrets, skip verification on a mutation, or run fixtures against a hosted URL or production database.
