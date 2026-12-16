# Workflow

## Runtime

Node ^22.22.0. When `node` on PATH is older and `test-results/runtime22/node.exe` exists, run
project commands with that binary (the repository's own convention).

## First run

```sh
npm ci
npm run setup          # creates .env if missing, applies SQLite migrations, generates client, prepares pose assets
npm run dev            # http://localhost:3000 (binds 127.0.0.1)
```

`setup` preserves an existing `.env`. Keep `BETTER_AUTH_URL` equal to the browser origin. Never
print environment values.

## Verification matrix

| Change touches         | Minimum evidence                                                                                              |
| ---------------------- | ------------------------------------------------------------------------------------------------------------- |
| Any source             | `npm run typecheck`, `npm run lint`, relevant unit tests, `npm run security:scan` before publishing           |
| Camera start/lifecycle | `tests/camera-access.test.ts`, `tests/e2e/video-workspace.spec.ts`, `model.spec.ts`, `capture-resize.spec.ts` |
| Meeting/practice UI    | Desktop + phone + short-landscape screenshots, `coach-layout.spec.ts`, `meeting-gallery.spec.ts`, axe scans   |
| Pose/counting          | Engine, geometry, continuity, replay, calibration and measurement tests; physical trials for accuracy claims  |
| Access/API             | API, roles, studio, coaching, next-phase and reports suites against the isolated server                       |
| Schema/records         | Additive SQLite rehearsal plus the PostgreSQL CI job, legacy/queue and correction tests                       |
| Release                | Production build, required CI gates, deployment health, correct alias, documented recovery                    |

## Commands

```sh
npm run typecheck        # next typegen && tsc --noEmit
npm run lint             # eslint . --max-warnings 72
npm run format:check     # prettier
npm test                 # vitest run (119 files)
npm run test:e2e         # playwright (needs a running server + Edge)
npm run test:a11y        # accessibility gate (writes docs/accessibility-report.json)
npm run security:files   # public file boundary
npm run security:scan    # boundary + Gitleaks over all history
npm run build            # assets, prisma generate, next build
npm run production:check # env validation
npm run db:postgres:check
```

Isolated runner (own DB in `test-results/coaching-phase.db`, own auth, no external services):

```sh
node scripts/local-coaching-check.mjs build     # migrate + generate + assets + next build
node scripts/local-coaching-check.mjs serve     # serve the build (GEEZ_TEST_PORT, default 3000)
node scripts/local-coaching-check.mjs unit      # vitest
node scripts/local-coaching-check.mjs api       # API suites: api roles studio coaching next account reports floor
node scripts/local-coaching-check.mjs e2e       # playwright
node scripts/local-coaching-check.mjs a11y      # accessibility
```

Run the server in one terminal and a check in another. The `studio` suite expects port 3000;
other suites honour `GEEZ_TEST_PORT`.

## Environment (names only)

`DATABASE_PROVIDER`, `DATABASE_URL`, `DIRECT_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`,
`LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `EMAIL_DELIVERY`, `EMAIL_FROM`,
`RESEND_API_KEY`, `SMTP_HOST/PORT/USER/PASSWORD`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`,
`STRIPE_PRICE_ID`, `CRON_SECRET`, `HEALTH_CHECK_TOKEN`, `PLATFORM_OPERATOR_EMAILS`,
`AUDIT_RETENTION_DAYS`, `ALERT_WEBHOOK_URL`, `GEEZ_MEAL_PHOTO_KEY`, `LANDING_STUDIO_ID`,
`LOG_LEVEL`, `WEEKLY_REPORT_EMAILS`, `SESSION_REMINDER_EMAILS`. `production-config.mjs` validates them.

## Release

1. Feature branch, PR, all CI gates green.
2. Apply paired migrations: `npm run db:postgres:migrate` (or the release workflow with environment approval).
3. Deploy; verify `/api/health` and the auth barrier.
4. Record the alias actually promoted and the recovery path.

## Troubleshooting

| Symptom                              | Cause / fix                                                                |
| ------------------------------------ | -------------------------------------------------------------------------- |
| Dozens of unrelated TS errors        | Stale Prisma client: `prisma generate`, then typecheck                     |
| `EADDRINUSE`                         | Another server is running; stop it (one server at a time)                  |
| Prisma engine DLL locked on Windows  | Stop the dev server before `next build`/generate                           |
| `format:check` fails only on Windows | CRLF checkout artifact; the index content (LF) is what CI checks           |
| SQLite write timeouts                | Single writer; the app serializes writes with `writeMetrics`               |
| Tests hang on a live class poll      | The isolated runner must own the DB; do not point fixtures at a hosted URL |
| Permission denied or 403 in a suite  | Wrong port (studio suite uses 3000) or missing `.env`                      |

## Evidence and handoff

Keep a short record: outcome, files (`path:line`), commands with exit codes, and remaining risk.
Never claim a result you did not run. Do not commit test artifacts, traces or databases.
