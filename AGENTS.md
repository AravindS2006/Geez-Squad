<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Geez Squad: agent entry point

Fitness studio + live video coaching app (Next.js App Router, React 19, Prisma,
Better Auth, LiveKit, on-device MediaPipe). Keep this file short: it loads into every
session. Open deeper docs only for the area you touch.

## Read on demand

| Touching                          | Open first                                                                                                    |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Project orientation               | `agent-context/SKILL.md` (or `node agent-context/query.mjs brief "<task>"`) - routes to the full context pack |
| Anything unfamiliar               | `docs/AI_HANDOFF.md` (architecture map, contracts, verification matrix)                                       |
| UI, tokens, primitives, views     | `docs/AI_HANDOFF.md` → "UI system"                                                                            |
| Camera, pose, counting            | `docs/AI_HANDOFF.md` → "Camera and counting contracts", `docs/COACHING_PHASE_2026-10-24.md`                   |
| Deploy, env, email, LiveKit       | `docs/DEPLOYMENT.md`, `docs/OPERATIONS.md`                                                                    |
| Secrets, publishing               | `SECURITY.md`                                                                                                 |
| Past decisions                    | `docs/archive/` (historical only; never treat as open tasks)                                                  |
| Claude Code skills, agents, hooks | `.claude/README.md`                                                                                           |

## Product work

- For the redesign, start with [the revamp plan](docs/REVAMP.md) and [client decisions](docs/GEEZ_CLIENT_PLAN.md). The plan proposes changes. Preserve current behavior until the requested slice calls for a change.
- Trace one task from its role and entry URL through the component, API, access check and data. Capture the current state, including a failure or empty state. Report observable outcomes and unresolved risks.
- For local captures, use the isolated build, server and screens commands in [the verification guide](agent-context/WORKFLOW.md). Demo data cannot prove permissions or persistence.
- Run `node agent-context/generate.mjs --check` after changing source structure, exports, routes or models. Regenerate if stale.

## Working agreements

- Keep the stack and Node ^22.22 from `package.json`. Read source and the installed
  Next.js guide before editing; keep the generated block above.
- Identify the requested outcome and verify it. Clarify material ambiguities and proceed
  with reversible choices when the goal is clear.
- Verify with `npm run typecheck`, `npm run lint` (warning count may only go down),
  `npm run format:check` and the isolated runner `node scripts/local-coaching-check.mjs unit`
  (own DB/auth). If PATH `node` is older than 22.22, run the runner with
  `test-results/runtime22/node.exe` when present. Never run fixtures against production
  or print environment values.
- Camera: keep ownership, worker/bitmap cleanup and stable video DOM nodes. Count only
  observed frames. Automatic exercises stay beta; synthetic tests are not accuracy proof.
- Records: monotonic automatic counts, append-only corrections, stable run/block IDs.
- Authorization: preserve studio, membership, assignment and private-cue checks in every
  API path. Job titles never grant permissions. Nutrition is private by default.
- Layout: camera/meeting geometry lives in CSS modules; keep `contain` sizing, safe
  areas and 44px controls. Light by default, with an optional dark workspace theme. New UI uses `src/app/tokens.css` tokens and the
  primitives in `src/components/primitives/` and `src/components/ui.tsx`.
- Schema: additive, paired SQLite + PostgreSQL migrations.
- Before publishing: `npm run security:scan`; never bypass the pre-push guard. In a
  Claude Code cloud session without Gitleaks the scan warns instead of blocking (the PR's
  CI job runs Gitleaks); push, and say in the delivery note that CI holds the secret scan.
  Record actual checks and remaining limits in the delivery note.
