# Free quest pilot and implementation handoff

## Decision

Pilot the service with two coaches before committing the full ₹12 lakh. The question is whether a real observation, one private tip, an optional retry and an agreed return date produce more attended and paid coaching than a standard trial. Never promise a physical result or market the service as a world first.

[The Quad](https://thequad.in/faq/) offers trials and virtual coaching. [Habuild](https://www.habuild.in/free-yoga-challenge) advertises free challenges. [Trainerize](https://www.trainerize.com/features/) sells a broad coach toolkit. [OpenAI](https://help.openai.com/en/articles/8400551-chatgpt-image-inputs-faq) and [Gemini](https://support.google.com/gemini/answer/14903178) support file-based analysis with limits. Sell the follow-through and measure it. An apparent improvement in a studio test means little if the member still cannot do the task they chose.

## What to show

1. **Owner** · Open Showcase → Challenges. Publish a current-month title and short tagline. Select **Preview quest**. Use **Copy this month’s Instagram link** only on the approved public domain. The link has the form `/quests?from=instagram&month=YYYY-MM`. The month follows Chennai time. A link from another month requires an explicit choice to see the current quest. Within a month the link follows the currently published quest. Avoid changing the offer during a campaign.
2. **Visitor** · At 390 × 844, open the link without logging in. Choose **Join for free**, enter contact information, format and a goal, give permission to arrange this session and submit. A successful response says that the studio must confirm. No seat, account, room credential or paid term is created. The general site still offers an ordinary free trial.
3. **Admin** · See the new entry in Enquiries. Acknowledge by the next staffed day. Confirm a staffed time or offer another slot. Keep the consented operational attendance list separate. No health or private coaching notes belong in Enquiries. Record the actual payment in the existing system before counting a sale.
4. **Host** · In Coach Logbook select **Coach a quest**. Assign numbers to one through five people present. Record observed, tip given and retry seen only when each happens. Use Defer, Resume or Undo. Close and reopen the panel without leaving the Logbook to resume. The checklist is intentionally ephemeral. Reloading or leaving the view clears it. It has no contact data, attendance authority, automatic messages or connection to private rooms.
5. **Member** · A live session appears above metrics and membership without an automatic journal dialog. Ordinary non-live first visits keep their once-daily journal. A coach can look up an assigned member in Logbook while front desk stays collapsed. Studio classes remain in the full menu.

Secondary routes are `/explore`, `/explore?view=stories`, `/explore?view=lab`, `/coaches`, `/scan` and `/quests`. Existing section links are mapped on public home after hydration. The homepage uses the first published gallery image and falls back to the existing founder image. Check the crop and rights before publishing. The automatic monthly fallback is editorial content. Publish an approved staffed challenge before promoting it.

## Data and failure boundaries

The public form posts to `/api/trials`. It accepts the established trial shape or a strict quest with month, title, optional challenge ID, a limited link-source label and a separate enumerated everyday goal. The server resolves the active landing studio and public challenge inside a serializable transaction. Invalid consent, foreign studio fields and stale offers are rejected. The existing local and shared throttles apply. Inactive or unavailable intake does not return success. WhatsApp opens a draft only.

The existing StudioEnquiry holds source, interest, name, phone, follow-up day and goal. For a quest, the interest carries the month, title, preferred format and, for custom entries, a short reference. A repeated matching name, number and interest leaves staff edits intact. Changes to identity, format or title may create a second row. The short reference is for display. Do not use it as a durable foreign key. Source is a link hint and can be changed by visitors. The anonymous traffic counter cannot resolve a view into a unique paying customer. Enquiries are admin-scoped. Guest identity is never a substitute for membership, assignment or room access.

## Proposed next release

- **Pilot owner** · Reconcile Enquiries with the existing external contact destination. Confirm adult eligibility, staffed capacity, the address and map pin, standard fees, cancellation terms, operating hours, consent language and retention. Guest service contact and marketing choices stay separate. The app still needs final operator policies.
- **Scheduling** · Use additive paired migrations for a studio-scoped quest session, registration and status history. Include host grants, start time, timezone, capacity, campaign ID, request idempotency key, permission version and timestamp. Allow requested → confirmed or waitlisted → attended, cancelled or absent. Verify two simultaneous claims on the last place and one waitlist promotion. Scope a host to the assigned session, excluding general contact lists.
- **Review** · On explicit enrolment and assignment transfer the chosen goal to a private review with owner, alternate routine, measurement conditions, day-seven check and day-28 return. Log the coach observation and member response separately. If they disagree, reopen with a named owner. Unknown stays unknown. Reassignment must revoke former access. No recorded call or workout upload is required.
- **Video** · Capture actual join, permission, first remote frame, audible prompt, frozen duration, disconnection and recovery timing without video or private contents. Test 1:1 and 1:5 across iPhone Safari, Android Chrome, laptop, weak Wi-Fi and handovers against the normal call app. Maintain stable media nodes, contain sizing, manual fallback, original counts and correction history. The first implementation changes entry only.
- **Funding** · Compare matched trial and quest cohorts at the normal fee. Count confirmed, attended, consultations held, additional receipts net of refunds and active attendance after 30 and 90 days. Include unpaid host hours. The example assumes ₹4,000 contribution for three paid months and ₹20,000 extra monthly costs. At 11 extra starts a month, year-one contribution before build is ₹12.12 lakh. At six it is ₹5.52 lakh. These are hypothetical, with no claim of proven revenue.

## Verification record

Node 22.22.0 with the isolated SQLite runner. The following is the verifier’s table for the core change. The temporary checklist, legacy section routing and final sizing were checked separately.

| Check | Command | Result | Duration |
|---|---|---|---:|
| Types | `npm run typecheck` | Pass | 109.2 s |
| Lint | `npm run lint` | Pass, 0 errors and 60 warnings, matching the documented baseline and below the cap of 72 | 172.8 s |
| Format | `npm run format:check` | Fail, 17 files unchanged from HEAD | 30.8 s |
| Units, sandbox | `node scripts/local-coaching-check.mjs unit` | 1 hook timeout, 1,145 passed, 2 skipped | 169.3 s |
| Units, isolated retry | `node scripts/local-coaching-check.mjs unit tests/site-analytics-routes.test.ts` | 1 hook timeout, 7 passed | 15.7 s |
| Units, diagnostic | Same file with `--hookTimeout=45000` | 8 passed | 17.0 s |
| Units, outside sandbox | `node scripts/local-coaching-check.mjs unit` | Pass with default timeouts, 1,146 passed, 2 skipped | 111.3 s |

The isolated API, roles, studio, coaching, next, reports and floor runs passed. The first browser pass had 30 successes and one 40px input failure. Automated axe checks reported zero violations in 82 sampled states. Browser evidence uses Edge, local fixture accounts and simulated media. Real devices, production email, a hosted LiveKit call, PostgreSQL, operator approval and commercial uptake require separate verification.

The final isolated production build passed after increasing the search input height, adding the guest checklist and remapping old links. All five targeted browser tests passed on this build, including the prior failure. Five additional axe scans of the host panel, floor, request dialog and dark pages found no violations. Touch simulation measured 44px checklist actions, 44px search and front-desk controls, 46px contact fields and a 48px submit button. The 15 final captures at 390 × 844, 844 × 390 and 1440 × 900 had no document overflow or uncaught page errors. Changed-file Prettier, focused ESLint, the context index and diff whitespace checks passed.

Reproduce with Node 22.22 or newer in the supported major. Run `node scripts/local-coaching-check.mjs build`, then `node scripts/local-coaching-check.mjs serve`. In a second terminal use `node scripts/local-coaching-check.mjs e2e tests/e2e/free-quest.spec.ts tests/e2e/trial-request.spec.ts tests/e2e/coach-logbook.spec.ts tests/e2e/trainee-mobile-layout.spec.ts tests/e2e/training-progress.spec.ts` and `node scripts/local-coaching-check.mjs a11y`. Keep test images and traces out of the repository.
