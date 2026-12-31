# agent-context

A portable, token-efficient context pack for AI coding agents working on Geez Squad.

## Files

| File           | Purpose                                                      | When to read            |
| -------------- | ------------------------------------------------------------ | ----------------------- |
| `SKILL.md`     | Entry point, routing table, context budget, invariants       | Always first            |
| `PROJECT.md`   | Product, roles, stack, architecture, domains, contracts      | Understanding the app   |
| `API.md`       | Every route and command action with auth and validation      | Touching the server     |
| `DATA.md`      | Prisma models, relations, migration policy, retention        | Touching the schema     |
| `SECURITY.md`  | Trust model, auth layers, secrets, uploads, LiveKit, headers | Touching auth or data   |
| `WORKFLOW.md`  | Setup, commands, checks, release, troubleshooting            | Running anything        |
| `PITFALLS.md`  | Mistakes that have caused real defects here                  | Before editing          |
| `MAP.md`       | Generated one-line map of every source file and its exports  | Lookup only             |
| `INDEX.json`   | Machine-readable index: files, exports, routes, models       | Consumed by `query.mjs` |
| `generate.mjs` | Rebuilds `INDEX.json` and `MAP.md` from the repo             | After moving files      |
| `query.mjs`    | Compact retrieval CLI                                        | Before grepping         |

## Wire it into an agent

- **Codex / OpenCode:** `AGENTS.md` already points here; nothing else is needed.
- **Claude Code:** `CLAUDE.md` imports `AGENTS.md`, so it inherits the pointer. A skill-aware setup can also load `SKILL.md` directly.
- **Anything else:** paste `SKILL.md` as the system/context seed, or put this folder in the agent's skill search path.

Run `node agent-context/generate.mjs --check` to compare the saved inventory with the working tree. The index includes styles and MJS. It uses text matching for route metadata. Confirm authorization and validation in source. A commit change alone does not make the inventory stale.

## Usage

```sh
node agent-context/query.mjs brief "add a voice-note retention job"
node agent-context/query.mjs find "requireStudio"
node agent-context/query.mjs route /api/command
node agent-context/query.mjs model WorkoutSet
node agent-context/query.mjs exports security
node agent-context/query.mjs stats
```

## Design goals

1. **Progressive disclosure** - a small entry file; large references loaded only when relevant.
2. **Retrieval over reading** - `query.mjs` answers from a compact index instead of the agent grepping and opening files.
3. **Density** - tables, short lines and stable ids, no marketing prose.
4. **Freshness without noise** - `generate.mjs` is deterministic and writes only the two generated files here.
5. **Portability** - plain Markdown, JSON and Node; no agent-specific API and no dependencies.
