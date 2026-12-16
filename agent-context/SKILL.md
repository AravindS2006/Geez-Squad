---
name: geez-squad
description: Complete project context for the Geez Squad repository (Next.js studio management and live fitness coaching app). Use whenever working on any task in this repo to find the right files and rules without reading the whole codebase.
---

# Geez Squad context pack

Token-efficient entry point for any AI agent (Claude, Codex, OpenCode, ...). Read this file, then
ONE reference file, then only the source ranges you need.

## 60-second orientation

- Next.js 16 App Router, React 19, TypeScript, Prisma 6 (SQLite locally, PostgreSQL in production), Better Auth, LiveKit, MediaPipe on-device pose.
- `src/app` = routes and pages, `src/components` = UI, `src/lib` = domain logic and access control, `prisma` = schema and paired migrations.
- Product: studio management plus live coaching. Roles: trainee, coach, admin/owner, reception staff, platform operator.
- Everything is server-authorized. The client never decides access.

## Read order (do this)

1. `node agent-context/query.mjs brief "<task>"` - prints what to read and the rules that apply.
2. Read the ONE reference file it points to (or the one in the routing table below).
3. `node agent-context/query.mjs find <symbol>` / `exports <file>` / `route <path>` / `model <name>` to locate source.
4. Read only those files, using offset/limit for large ones.

## Routing table

| Task touches                            | Read                               |
| --------------------------------------- | ---------------------------------- |
| API route, server action, webhook, cron | `API.md`, then `SECURITY.md`       |
| Auth, session, origin, permissions      | `SECURITY.md`                      |
| Prisma schema or migration              | `DATA.md`                          |
| Camera, pose, counting, workout player  | `PROJECT.md` (Camera and counting) |
| UI, layout, responsive                  | `PROJECT.md` (UI system)           |
| Setup, tests, build, deploy             | `WORKFLOW.md`                      |
| Anything surprising, before editing     | `PITFALLS.md`                      |
| Whole product, features, architecture   | `PROJECT.md`                       |

## Context budget (hard rules)

- Never read the whole repo, `MAP.md` or `INDEX.json` in one go; query first.
- At most ONE reference doc before acting; at most about 10 source files.
- Prefer `git grep -n` over reading whole files.
- Do not paste file contents into chat; cite `path:line`.
- After adding or moving files: `node agent-context/generate.mjs` (writes only `INDEX.json` and `MAP.md` here).

## Invariants (never break)

1. Authorize on the server, inside the query, for every id.
2. One studio per account; staff job titles grant nothing.
3. Nutrition is private by default.
4. Camera: count observed frames only, close every bitmap, stop only tracks you own.
5. Schema changes are additive with paired SQLite and PostgreSQL migrations.
6. Never commit secrets or print environment values.
7. Light-only UI; use tokens and the owning CSS module.
8. Live sessions are never recorded.

## Verification

`npm run typecheck`, `npm run lint`, `npm run format:check`, `npm test`. Integration and browser
suites use the isolated runner: `node scripts/local-coaching-check.mjs <check>` (see `WORKFLOW.md`).

## Handoff

End with: outcome, files changed (`path:line`), the exact checks run, and remaining risk. Keep it short.
