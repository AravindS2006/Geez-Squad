# Geez Squad delivery ledger

## Verified foundation
- [x] Audit the existing Next.js 16, React 19, Prisma 6, Better Auth, LiveKit and MediaPipe architecture at 904f886.
- [x] Independent staging workflow in PR #82. Verified all 27 baseline migrations on disposable PostgreSQL. Hosted environment setup remains an operator step.
- [x] Identify existing role navigation, studio and assignment policies, live session snapshots, coaching logbook, weekly meals and shared nutrition permissions.

## Trainer workspace
- [x] Daily live schedule, dated calendar, private notes, follow-ups and plan coverage counts for active linked clients.
- [x] SQLite build, PostgreSQL feature migration rehearsal and 147 authenticated role checks.
- [x] Desktop, laptop, tablet and mobile coach overview width assertions. Mobile role flow and accessibility checks passed.
- [x] Optional browser-local dark appearance for the workspace shell. Live and practice surfaces retain their own appearance.
- [ ] Verify all legacy screens and overlays in dark mode and real-device Safari.
- [x] Exercise search and equipment filters, 12 Free Exercise DB references and two OpenMoji illustrations.
- [x] Workout duplication, ordering, cue and target RPE fields. Food search and portion calculator.
- [ ] Weekly workout programming, individual plan version history and substitutions.
- [ ] Verified nutrition imports, allergy safeguards, meal templates and adherence reports.
- [ ] Trainer availability, leave, appointment conflicts and attendance.
- [x] Verify author isolation, reassignment, task completion and private note removal in the role suite.

## Subsequent work
- [ ] Complete client and admin workflows including branch management, invoicing and expenses.
- [ ] Complete progress reports and trainer-reviewed AI, then reminders and retention automation.
- [ ] Verify protected deployment settings and pilot on isolated preview services before release.

## Blocked
- [ ] Wger, USDA, ICMR-NIN and Wikimedia API access. Cloud network returned HTTP 403 at the proxy. Do not promote unsourced estimates to verified records.

## Milestone verification

- [x] Production build and type checks, formatting and ESLint (64 warnings, zero errors). The starting checkout had 67 warnings.
- [x] Vitest passed 1,143 tests with two skipped on the trainer branch. Authenticated suites passed 180 API checks, 147 role checks and 49 coaching checks.
- [x] Chromium verified saved plan cues, effort, reordering, duplication, library search, theme persistence, private follow-ups, role layouts and member booking. These are two focused browser scenarios.
- [x] Database comparison reported no drift on the disposable SQLite and PostgreSQL databases. No hosted migrations were executed.
- [x] semver 7.8.6 cleared the production audit. The development audit still reports a low-severity minimatch advisory under ESLint.
- [ ] Review the full GitHub Actions matrix on both PRs and verify protected environment configuration before an operator runs the staging workflow.
