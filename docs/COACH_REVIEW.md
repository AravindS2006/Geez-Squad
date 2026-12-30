# Coaching Assistant & Weekly Review (`CoachReview`)

Added as an isolated vertical slice with no schema changes, no modifications to existing files, and no automatic assignments.

## Owned files

| Layer | File | Purpose |
| --- | --- | --- |
| Pure domain | [`src/lib/coach-review.ts`](../src/lib/coach-review.ts) | Window math, assignment-scoped retention & progression signals, deidentification builder + leak guard, deterministic local draft builder, Zod schemas |
| Optional Gen AI | [`src/lib/coach-review-ai.ts`](../src/lib/coach-review-ai.ts) | Server-only OpenAI-compatible client gated by studio env vars; verifies deidentification before egress |
| Server loader | [`src/lib/coach-review-server.ts`](../src/lib/coach-review-server.ts) | Transaction-scoped Prisma loader respecting studio roles, `coachTraineeWhere`, `requireTraineeAccess`, and `assignedAt` |
| API route | [`src/app/api/coach-review/route.ts`](../src/app/api/coach-review/route.ts) | `GET` weekly review summary + AI status; `POST` deterministic or consented deidentified AI draft |
| Component | [`src/components/coach-review.tsx`](../src/components/coach-review.tsx) | Named export `CoachReview({ data: WorkspaceData })` with tabs for Weekly review, Trainee insights, and Assistant draft |
| Styles | [`src/components/coach-review.module.css`](../src/components/coach-review.module.css) | Token-driven responsive layout (`tokens.css`), 44px controls on phone |
| Tests | [`tests/coach-review.test.ts`](../tests/coach-review.test.ts) | Unit, deidentification, AI helper, and mocked API route authorization/consent tests |

## Mounting `CoachReview`

The parent workspace mounts the named export directly:

```tsx
import { CoachReview } from '@/components/coach-review';

<CoachReview data={workspace} />
```

In `/demo`, `CoachReview` builds the review and deterministic drafts locally in memory and keeps external AI drafting disabled.

## Optional configured Gen AI

External AI drafting is **off by default**. To enable it on a studio deployment, configure:

- `COACH_AI_API_KEY` (required): API key for the OpenAI-compatible provider.
- `COACH_AI_BASE_URL` (optional): Defaults to `https://api.openai.com/v1`. Must use `https://` in production (loopback `http://` is permitted only outside production).
- `COACH_AI_MODEL` (optional): Defaults to `gpt-4o-mini`.

No env values, API keys, or endpoint URLs are ever returned to the client or written to audit logs.

## Privacy, assignment & control guarantees

- **Studio & assignment scope**: Non-admin coaches see only actively assigned trainees and records dated on or after `primaryCoach.assignedAt`. Unassigned or cross-studio `userId` queries return `404`. Trainees receive `403`.
- **Nutrition privacy**: `nutritionProfile` and `nutritionEntry` are never queried by `loadCoachReview` and never included in review payloads or AI drafts.
- **Explicit consent & deidentification**:
  - The UI shows the exact `DeidentifiedReviewPayload` JSON before the coach can opt in.
  - Consent is unchecked by default and resets whenever the selected trainee, window, or focus changes.
  - `POST /api/coach-review` with `mode: 'ai'` requires `{ accepted: true, acknowledgedDeidentified: true, version: 'v1' }` and rejects missing/partial consent with `400`.
  - Direct/indirect identifiers (names, emails, phones, user/studio IDs, coach notes, check-in free text, class titles, custom exercise names, exact ISO timestamps) are stripped. `assertDeidentifiedPayload` runs before egress.
- **Evidence-based rules & no blame**:
  - Progression never blends different exercises, `ruleVersion` values, `targetUnit` (`reps` vs `seconds`), or `measurementSource`.
  - Load volume trends require explicit `loadBasis` on every compared set.
  - Append-only coach corrections are respected via `effectiveWorkoutSet`.
  - Missing logs explicitly state that absence of a log does not mean a missed session.
  - Newly assigned trainees (< 7 visible days) are never flagged as inactive.
- **No automatic assignment**: Every suggested action and draft sets `autoAssign: false` and `requiresCoachReview: true`. Audit events record only `{ studioId, mode, windowDays, focus, consentVersion, deidentified, autoAssign: false }` — never raw draft text or PII.
