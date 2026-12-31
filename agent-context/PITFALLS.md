# Pitfalls

Project-specific traps. Each one has caused (or would cause) a real defect here.

## Context and process

1. **Reading the whole repo.** Use `query.mjs brief` / `find` and `git grep -n` first. `MAP.md` and `INDEX.json` are for lookup, not for loading.
2. **Trusting memory of Next.js.** This is Next 16 with breaking changes. Read `node_modules/next/dist/docs/` before using a Next API.
3. **Hiding a button instead of fixing the server.** Every access decision is re-made in the route or query.
4. **Committing directly to master or force-pushing.** Feature branch, PR, no bypassing hooks.
5. **Retrying the same failing command.** After two failures, re-plan from the actual error.

## Authorization

6. **Trusting ids, roles or flags from the request body.** `studioId`, `ownerId`, `role` and `userId` come from the session or are checked in a studio-scoped query.
7. **`requireUser` without a studio scope.** Many routes need `requireStudio(...)`, `requireTraineeAccess`, `participation()` or `classPermissions()` on top.
8. **Using the session cookie cache for a sensitive action.** Pass `{ freshSession: true }`; only the metrics heartbeat uses the cache.
9. **Treating a job title or `User.role` as permission.** Grants live in `StudioRoleGrant`, `Membership` and `PrimaryCoachAssignment`.
10. **Forgetting the trainee grant.** A revoked trainee grant is final even if a legacy `Membership` row remains.

## Requests and secrets

11. **No origin check on a mutation.** `readJson` checks origin; binary uploads must call `checkOrigin(request)` themselves.
12. **Broadening `trustedOrigins`.** Never add wildcards (`https://*.vercel.app`, `http://localhost:*`); preview hosts are derived only when `VERCEL_ENV=preview`.
13. **Non-constant-time secret comparison.** Use equal-length buffers plus `timingSafeEqual`, and fail closed when the secret is unset.
14. **Logging a secret, token, email, phone or request body.** The logger only keeps allow-listed, redacted fields.
15. **Printing `.env` values.** Check presence only.
16. **Trusting client headers for identity.** Use the session; forwarded headers are only rate-limit hints (last XFF entry, never the first).

## Data

17. **Editing an applied migration, `prisma migrate reset`, `db push`.** Write a new paired migration instead.
18. **A migration for only one provider.** Both `prisma/migrations/<ts>_<name>` and `prisma/postgres/migrations/<ts>_<name>` (same name).
19. **Editing generated files.** `prisma/postgres/schema.prisma`, `public/pose-assets`, `public/{models,wasm,vision}`, `next-env.d.ts`, `tsconfig.tsbuildinfo`.
20. **Stale Prisma client.** After a schema change: `prisma generate`, then typecheck. A stale client produces 30 unrelated TS errors.
21. **Assuming `String` status fields are enums.** They are validated in zod, not the database.
22. **Unbounded `findMany`.** Use `take`, cursors and the existing windows.
23. **Casting JSON columns blindly.** `blocks` and `workoutSnapshot` are `as unknown as Block[]` at some read sites; malformed legacy data can throw during render.

## Camera and counting

24. **Feeding display output into measurement.** The overlay/one-euro smoothing is for drawing only.
25. **Opening a second camera in a live class.** Analyze the LiveKit local track.
26. **Stopping a borrowed track.** Stop only streams you requested.
27. **Forgetting to close an `ImageBitmap`** on every path, including errors and disposal races.
28. **Two inferences in flight.** One frame at a time.
29. **Assuming a rep increments by exactly one**, or that left/right never swap. Use rep events and the arm totals.
30. **Claiming accuracy from synthetic tests.** Physical-device validation is a separate open gate; automatic profiles stay beta.
31. **Recording a live session.** Never.

## UI

32. **Unrequested theme changes.** Preserve the current theme unless the brief changes it.
33. **Global CSS overrides instead of the owning module.** Room geometry lives in `meeting-workspace.module.css`, practice in `camera-practice.module.css`.
34. **Covering the video or moving its DOM node.** Stable nodes, `contain` sizing, safe areas, 44 px controls.
35. **A route `loading.tsx` above a redirecting page.** Streaming turns a 307 into a 200.
36. **Skipping phone/landscape checks.** Test phone, desktop and short landscape.

## Environment

37. **Running the dev server and a production build at once on Windows.** The Prisma engine DLL locks; stop the server first.
38. **PATH Node older than 22.22.** Use the pinned runtime when present (`test-results/runtime22/node.exe`).
39. **Running fixtures against a hosted URL or production database.** Only the isolated local runner.
40. **Blaming Prettier on Windows CRLF checkouts.** `format:check` reads the working tree; index content (LF) is what CI checks.
