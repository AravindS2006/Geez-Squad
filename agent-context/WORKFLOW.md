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

## Reviewing a redesign locally

Use Node 22.22.x from this checkout. In PowerShell, if needed, prepend the bundled runtime with `$env:Path = "$PWD\test-results\runtime22;$env:Path"` in each terminal, then confirm with `node -v`. Use a free port 3000 for browser suites. Some fixtures explicitly require it.

1. In the first terminal run `node scripts/local-coaching-check.mjs build`, then `node scripts/local-coaching-check.mjs serve`. Stop the isolated server before rebuilding. Do not use an existing development or hosted server with these fixtures.
2. In the second terminal run `node scripts/local-coaching-check.mjs screens`. Edge captures 46 public and signed-in destinations at 390×844 and 1440×900, with reduced motion. The local owner, coach and member come from the accessibility fixture and are cleaned up after the run. Use the same port and isolated DB in both terminals.
3. Inspect the JPEGs in `test-results/screens/` and review `summary.json`. A non-200 response, unexpected destination, uncaught page error or document overflow greater than one pixel fails the check. The logged-out invite intentionally lands at login. A 200 can still show an empty state or an in-app fallback. Confirm headings and role-specific actions visually. The first trainee Home visit can show the once-daily journal over Home. Screens in the same role share browser storage. Preserve before images separately locally if comparing runs. Do not commit or publish these artifacts.
4. The height is document height, not interaction cost. The count of small controls uses intersecting bounding boxes under 44 CSS pixels in either dimension, including links. Check clipped, covered, inline and disabled controls manually. This is a triage aid. Run `node scripts/local-coaching-check.mjs a11y` for axe and `node scripts/local-coaching-check.mjs e2e <spec-name>.spec.ts` for task behavior. Add keyboard, zoom, short landscape, device and network checks as relevant. The capture script does not exercise a call, record media or prove authorization.
5. Stop the server when finished. For a focused handoff, report role, entry path, changed behavior, screenshots, tests, failures and unknowns. Track follow-ups against the acceptance criteria in [the plan](../docs/REVAMP.md).
